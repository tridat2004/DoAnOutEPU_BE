import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { createHash, randomBytes } from 'crypto';
import { hash } from 'bcryptjs';
import { User } from '../users/entities/user.entity';
import { ProjectMember } from '../projects/entities/project-member.entity';
import { Role } from '../auth/entities/role.entity';
import { SystemRole } from '../auth/constants/system-role.constant';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { AcceptInviteDto, InviteDto } from './talent.dto';
import { TalentService } from './talent.service';
import { NotificationsService } from '../notifications/notifications.service';
import { InvitationMailService } from './invitation-mail.service';
import { AppErrors } from '../../common/exceptions/exception';
const MAX_MAILS_PER_ADDRESS_PER_DAY = 5;
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
type Invitation = {
  id: string;
  project_id: string;
  email: string;
  role_id: string;
  invited_by: string;
  proposed_skills: { skillId: string; level: number }[];
  expires_at: Date;
  accepted_at: Date | null;
  revoked_at: Date | null;
  delivery_status: string;
};
type PendingInvitation = {
  id: string;
  email: string;
  role: string;
  createdAt: Date;
  expiresAt: Date;
  deliveryStatus: string;
};
@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);
  constructor(
    private readonly db: DataSource,
    private readonly talent: TalentService,
    private readonly mail: InvitationMailService,
    private readonly notifications: NotificationsService,
  ) {}
  async create(projectId: string, dto: InviteDto, actor: AuthenticatedUser) {
    const project = await this.talent.authorizeProject(projectId, actor);
    this.mail.assertConfigured();
    const email = dto.email.trim().toLowerCase();
    const [existing]: { id: string }[] = await this.db.query(
      'SELECT id FROM users WHERE lower(email)=lower($1)',
      [email],
    );
    if (existing)
      throw new ConflictException('This email already has an account. Select the existing user.');
    const skills = await this.talent.validateSkills(dto.skills);
    const role = await this.db.manager.findOneBy(Role, { id: dto.roleId });
    if (!role) throw new BadRequestException('Invalid project role');
    const token = randomBytes(32).toString('hex');
    const invite = await this.db.transaction(async (tx) => {
      await this.assertCanInvite(tx, projectId, email, actor.id);
      const [row]: { id: string }[] = await tx.query(
        `INSERT INTO project_invitations(project_id,email,role_id,invited_by,token_hash,proposed_skills,expires_at) VALUES ($1,$2,$3,$4,$5,$6,now()+interval '7 days') RETURNING id`,
        [
          projectId,
          email,
          role.id,
          actor.id,
          tokenHash(token),
          JSON.stringify(skills.map(({ skillId, level }) => ({ skillId, level }))),
        ],
      );
      return row;
    });
    try {
      await this.mail.send(email, project.name, token, {
        inviter: actor.fullName,
        role: role.name,
      });
    } catch (error) {
      await this.db.query(
        "UPDATE project_invitations SET revoked_at=now(),delivery_status='failed' WHERE id=$1",
        [invite.id],
      );
      throw error;
    }
    await this.db.query("UPDATE project_invitations SET delivery_status='sent' WHERE id=$1", [
      invite.id,
    ]);
    return { id: invite.id, email, deliveryStatus: 'sent' };
  }
  /**
   * Any signed-in person can create a project and invite from it, so mails are capped per sender and
   * per recipient. Revoked invitations still count: their mail was sent.
   */
  private async assertCanInvite(
    tx: EntityManager,
    projectId: string,
    email: string,
    inviterId: string,
  ) {
    // Requests from one sender or to one address wait here, so each sees the invitations before it.
    // Always sender first, then address: a fixed order cannot deadlock.
    for (const key of [`invite:from:${inviterId}`, `invite:to:${email}`])
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);

    // A row stuck in 'pending' means the server stopped while sending; it must not block for a week.
    const [pending]: unknown[] = await tx.query(
      `SELECT 1 FROM project_invitations WHERE project_id=$1 AND email=$2 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now()
        AND (delivery_status='sent' OR created_at>now()-interval '2 minutes') LIMIT 1`,
      [projectId, email],
    );
    if (pending) throw AppErrors.invitation.alreadyPending();

    const [sent]: { byInviter: number; toEmail: number }[] = await tx.query(
      `SELECT count(*) FILTER (WHERE invited_by=$1)::int AS "byInviter", count(*) FILTER (WHERE email=$2)::int AS "toEmail"
         FROM project_invitations
        WHERE (invited_by=$1 OR email=$2) AND created_at>now()-interval '1 day' AND delivery_status<>'failed'`,
      [inviterId, email],
    );
    if (sent.byInviter >= (Number(process.env.INVITATIONS_PER_DAY) || 20))
      throw AppErrors.invitation.dailyLimit();
    if (sent.toEmail >= MAX_MAILS_PER_ADDRESS_PER_DAY)
      throw AppErrors.invitation.recipientDailyLimit();
  }
  async list(projectId: string, actor: AuthenticatedUser): Promise<PendingInvitation[]> {
    await this.talent.authorizeProject(projectId, actor);
    return this.db.query(
      `SELECT i.id,i.email,r.name AS role,i.created_at AS "createdAt",i.expires_at AS "expiresAt",i.delivery_status AS "deliveryStatus" FROM project_invitations i JOIN roles r ON r.id=i.role_id WHERE i.project_id=$1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now() AND i.delivery_status='sent' ORDER BY i.created_at DESC, i.id DESC`,
      [projectId],
    );
  }
  async revoke(projectId: string, id: string, actor: AuthenticatedUser) {
    await this.talent.authorizeProject(projectId, actor);
    await this.db.query(
      'UPDATE project_invitations SET revoked_at=now() WHERE id=$1 AND project_id=$2 AND accepted_at IS NULL',
      [id, projectId],
    );
    return { id };
  }
  private async active(token: string, tx: EntityManager, lock = false): Promise<Invitation> {
    const [invite]: Invitation[] = await tx.query(
      'SELECT * FROM project_invitations WHERE token_hash=$1' + (lock ? ' FOR UPDATE' : ''),
      [tokenHash(token)],
    );
    if (
      !invite ||
      invite.revoked_at ||
      invite.accepted_at ||
      new Date(invite.expires_at).getTime() <= Date.now() ||
      invite.delivery_status !== 'sent'
    )
      throw new NotFoundException('This invitation is invalid, expired or already used');
    // Invitations stop working when the inviter loses management access or project is archived.
    await this.talent.authorizeProject(
      invite.project_id,
      { id: invite.invited_by } as AuthenticatedUser,
      tx,
    );
    return invite;
  }
  async preview(token: string) {
    const invite = await this.active(token, this.db.manager);
    const [project]: { name: string }[] = await this.db.query(
      'SELECT name FROM projects WHERE id=$1',
      [invite.project_id],
    );
    const [role]: { name: string }[] = await this.db.query('SELECT name FROM roles WHERE id=$1', [
      invite.role_id,
    ]);
    const [existing]: { id: string }[] = await this.db.query(
      'SELECT id FROM users WHERE lower(email)=lower($1)',
      [invite.email],
    );
    const catalog = await this.talent.catalog();
    return {
      email: invite.email,
      projectName: project.name,
      role: role.name,
      expiresAt: invite.expires_at,
      hasAccount: !!existing,
      skills: invite.proposed_skills.map((s) => ({
        ...s,
        name: catalog.find((c) => c.id === s.skillId)?.name ?? 'Unknown skill',
      })),
    };
  }
  async acceptNew(dto: AcceptInviteDto) {
    // Avoid expensive password hashing for unknown/expired tokens.
    await this.active(dto.token, this.db.manager);
    const passwordHash = await hash(dto.password, 12);
    try {
      const joined = await this.db.transaction(async (tx) => {
        const invite = await this.active(dto.token, tx, true);
        const [existing]: { id: string }[] = await tx.query(
          'SELECT id FROM users WHERE lower(email)=lower($1) OR lower(username)=lower($2)',
          [invite.email, dto.username],
        );
        if (existing)
          throw new ConflictException(
            'Account or username already exists. Sign in if this email belongs to you, or choose another username.',
          );
        const skills = await this.talent.validateSkills(dto.skills, tx);
        const user = await tx.save(
          User,
          tx.create(User, {
            email: invite.email,
            username: dto.username,
            fullName: dto.fullName,
            passwordHash,
            isActive: true,
            systemRole: SystemRole.USER,
          }),
        );
        await tx.query('INSERT INTO user_profiles(user_id) VALUES ($1)', [user.id]);
        for (const s of skills)
          await tx.query(
            "INSERT INTO user_skills(user_id,skill_name,level_score,catalog_id,source) VALUES ($1,$2,$3,$4,'self')",
            [user.id, s.name, s.level * 20, s.skillId],
          );
        await this.join(tx, invite, user);
        return { invite, user };
      });
      return await this.announce(joined.invite, joined.user);
    } catch (error) {
      if ((error as { code?: string }).code === '23505')
        throw new ConflictException('Account or membership already exists');
      throw error;
    }
  }
  async acceptExisting(token: string, actor: AuthenticatedUser) {
    const joined = await this.db.transaction(async (tx) => {
      const invite = await this.active(token, tx, true);
      const user = await tx.findOneBy(User, { id: actor.id, isActive: true });
      if (!user || user.email.toLowerCase() !== invite.email.toLowerCase())
        throw new ForbiddenException('Sign in with the invited email address');
      return { invite, user, isNew: await this.join(tx, invite, user) };
    });
    return joined.isNew
      ? this.announce(joined.invite, joined.user)
      : { projectId: joined.invite.project_id, email: joined.invite.email };
  }
  private async join(tx: EntityManager, invite: Invitation, user: User) {
    // Ignore pre-filled suggestions for an existing user: never overwrite their skills.
    const exists = await tx.findOneBy(ProjectMember, {
      project: { id: invite.project_id },
      user: { id: user.id },
    });
    if (!exists)
      await tx.save(
        ProjectMember,
        tx.create(ProjectMember, {
          project: { id: invite.project_id },
          user,
          role: { id: invite.role_id },
          joinedAt: new Date(),
        }),
      );
    await tx.query('UPDATE project_invitations SET accepted_at=now() WHERE id=$1', [invite.id]);
    return !exists;
  }
  /** Tells the new member and the person who invited them. They have joined already, so a failure here is only logged. */
  private async announce(invite: Invitation, user: User) {
    try {
      const [project]: { name: string }[] = await this.db.query(
        'SELECT name FROM projects WHERE id=$1',
        [invite.project_id],
      );
      await this.notifications.notifyProjectMemberAdded(user.id, project.name, invite.project_id);
      await this.notifications.notifyInvitationAccepted(
        invite.invited_by,
        user.fullName,
        project.name,
        invite.project_id,
      );
    } catch (error) {
      this.logger.error(`Invitation notifications failed: ${String(error)}`);
    }
    return { projectId: invite.project_id, email: invite.email };
  }
}
