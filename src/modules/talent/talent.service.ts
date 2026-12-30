import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { UserSkill } from '../ai-assignment/entities/user-skill.entity';
import { ProjectMember } from '../projects/entities/project-member.entity';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { SystemRole } from '../auth/constants/system-role.constant';
import { assertSkillEditor } from './talent.policy';
import { NewSkillDto, SaveProfileDto, SkillChoiceDto } from './talent.dto';
export type CatalogSkill = {
  id: string;
  name: string;
  category: string;
  status?: 'approved' | 'pending';
  aliases: string[];
};
type SkillRow = Omit<CatalogSkill, 'aliases'>;
type DirectoryPerson = {
  id: string;
  fullName: string;
  username: string;
  email: string;
  isActive: boolean;
  systemRole: SystemRole;
  bio: string;
  availabilityHours: number | null;
  projectCount: number;
  openTasks: number;
  skills: { id: string; name: string; level: number }[];
};
@Injectable()
export class TalentService {
  constructor(private readonly db: DataSource) {}
  async directory(actorId: string, keyword = '', page = 1, limit = 20) {
    const actor = await this.db.manager.findOneBy(User, { id: actorId, isActive: true });
    if (!actor) throw new ForbiddenException('Active account required');
    const [manager]: unknown[] = await this.db.query(
      `SELECT 1 FROM project_members m JOIN projects p ON p.id=m.project_id
      JOIN role_permissions rp ON rp.role_id=m.role_id JOIN permissions perm ON perm.id=rp.permission_id
      WHERE m.user_id=$1 AND p.deleted_at IS NULL AND p.archived_at IS NULL AND perm.code='project.manage_members' LIMIT 1`,
      [actorId],
    );
    const all = actor.systemRole === SystemRole.ADMIN || !!manager;
    const where = `(u.is_active=true OR $2) AND ($2 OR u.id=$1 OR EXISTS(
      SELECT 1 FROM project_members me JOIN project_members peer ON peer.project_id=me.project_id
      JOIN projects p ON p.id=me.project_id WHERE me.user_id=$1 AND peer.user_id=u.id AND p.deleted_at IS NULL AND p.archived_at IS NULL))
      AND (u.full_name ILIKE $3 OR u.email ILIKE $3 OR u.username ILIKE $3 OR EXISTS(
        SELECT 1 FROM user_skills us JOIN skills sk ON sk.id=us.catalog_id WHERE us.user_id=u.id AND sk.name ILIKE $3))`;
    const args = [actorId, all, '%' + keyword.trim().replace(/[%_\\]/g, '\\$&') + '%'];
    return this.db.transaction('REPEATABLE READ', async (tx) => {
      const [{ total }]: { total: number }[] = await tx.query(
        'SELECT count(*)::int AS total FROM users u WHERE ' + where,
        args,
      );
      const items: DirectoryPerson[] = await tx.query(
        `SELECT u.id,u.full_name AS "fullName",u.username,u.email,u.is_active AS "isActive",u.system_role AS "systemRole",
        COALESCE(up.bio,'') AS bio,up.availability_hours AS "availabilityHours",
        (SELECT count(*)::int FROM project_members pm JOIN projects p ON p.id=pm.project_id WHERE pm.user_id=u.id AND p.deleted_at IS NULL AND p.archived_at IS NULL) AS "projectCount",
        (SELECT count(*)::int FROM tasks t JOIN projects p ON p.id=t.project_id JOIN task_statuses st ON st.id=t.status_id WHERE t.assignee_user_id=u.id AND t.deleted_at IS NULL AND p.deleted_at IS NULL AND p.archived_at IS NULL AND NOT st.is_done) AS "openTasks",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',sk.id,'name',sk.name,'level',x.level) ORDER BY sk.name)
          FROM (SELECT catalog_id,LEAST(5,GREATEST(1,ROUND(MAX(level_score)/20.0)))::int AS level FROM user_skills WHERE user_id=u.id GROUP BY catalog_id) x JOIN skills sk ON sk.id=x.catalog_id),'[]'::jsonb) AS skills
        FROM users u LEFT JOIN user_profiles up ON up.user_id=u.id WHERE ${where} ORDER BY u.full_name,u.id LIMIT $4 OFFSET $5`,
        [...args, limit, (page - 1) * limit],
      );
      return {
        items,
        total,
        page,
        totalPages: Math.ceil(total / limit),
        scope: all ? 'system' : 'shared-projects',
      };
    });
  }
  catalog(): Promise<CatalogSkill[]> {
    return this.db.query(
      `SELECT s.id, s.name, s.category, s.status, COALESCE(array_agg(a.alias) FILTER (WHERE a.alias IS NOT NULL),'{}') AS aliases FROM skills s LEFT JOIN skill_aliases a ON a.skill_id=s.id GROUP BY s.id ORDER BY s.name`,
    );
  }
  async findCatalogSkill(name: string): Promise<CatalogSkill | null> {
    const [skill]: CatalogSkill[] = await this.db.query(
      'SELECT s.* FROM skills s JOIN skill_aliases a ON a.skill_id=s.id WHERE a.alias=$1 LIMIT 1',
      [name.toLowerCase()],
    );
    return skill ?? null;
  }
  async createSkill(dto: NewSkillDto) {
    return this.db.transaction(async (tx) => {
      const [existing]: SkillRow[] = await tx.query(
        'SELECT s.* FROM skills s JOIN skill_aliases a ON a.skill_id=s.id WHERE a.alias=$1',
        [dto.name.toLowerCase()],
      );
      if (existing) return existing;
      await tx.query('INSERT INTO skills(name,category) VALUES ($1,$2) ON CONFLICT DO NOTHING', [
        dto.name,
        dto.category,
      ]);
      const [skill]: SkillRow[] = await tx.query(
        'SELECT * FROM skills WHERE lower(name)=lower($1)',
        [dto.name],
      );
      await tx.query(
        'INSERT INTO skill_aliases(alias,skill_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [dto.name.toLowerCase(), skill.id],
      );
      return skill;
    });
  }
  async skillRows(userId: string, manager = this.db.manager) {
    const rows: {
      id: string;
      skillId: string;
      skillName: string;
      levelScore: number;
      category: string;
      source: string;
    }[] = await manager.query(
      `SELECT us.id, us.catalog_id AS "skillId", COALESCE(s.name,us.skill_name) AS "skillName", us.level_score AS "levelScore", COALESCE(s.category,'Other') AS category, us.source FROM user_skills us LEFT JOIN skills s ON s.id=us.catalog_id WHERE us.user_id=$1 ORDER BY us.level_score DESC,us.skill_name`,
      [userId],
    );
    return [...new Map(rows.map((r) => [r.skillId || r.id, r] as const).reverse()).values()].map(
      (r) => ({ ...r, level: Math.max(1, Math.min(5, Math.round(r.levelScore / 20))) }),
    );
  }
  async profile(userId: string) {
    const user = await this.db.manager.findOneBy(User, { id: userId, isActive: true });
    if (!user) throw new NotFoundException('User not found');
    const [details]: { bio: string; availabilityHours: number; version: number }[] =
      await this.db.query(
        'SELECT bio,availability_hours AS "availabilityHours",version FROM user_profiles WHERE user_id=$1',
        [userId],
      );
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      username: user.username,
      ...(details ?? { bio: '', availabilityHours: 40, version: 0 }),
      skills: await this.skillRows(userId),
    };
  }
  async validateSkills(skills: SkillChoiceDto[], manager = this.db.manager) {
    if (!skills.length) return [];
    if (new Set(skills.map((s) => s.skillId)).size !== skills.length)
      throw new BadRequestException('Duplicate skills');
    const catalog: { id: string; name: string }[] = await manager.query(
      'SELECT id,name FROM skills WHERE id=ANY($1::uuid[])',
      [skills.map((s) => s.skillId)],
    );
    if (catalog.length !== skills.length)
      throw new BadRequestException('Choose skills from the catalog');
    return skills.map((s) => ({ ...s, name: catalog.find((c) => c.id === s.skillId)!.name }));
  }
  async save(userId: string, dto: SaveProfileDto, actor: AuthenticatedUser) {
    assertSkillEditor(actor, userId);
    await this.db.transaction(async (tx) => {
      const user = await tx.findOne(User, {
        where: { id: userId, isActive: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('User not found');
      const [profile]: { version: number }[] = await tx.query(
        'SELECT version FROM user_profiles WHERE user_id=$1',
        [userId],
      );
      if ((profile?.version ?? 0) !== dto.version)
        throw new ConflictException('Profile changed in another session. Reload before saving.');
      const skills = await this.validateSkills(dto.skills, tx);
      user.fullName = dto.fullName;
      await tx.save(User, user);
      await tx.query(
        `INSERT INTO user_profiles(user_id,bio,availability_hours,version) VALUES ($1,$2,$3,1) ON CONFLICT (user_id) DO UPDATE SET bio=$2,availability_hours=$3,version=user_profiles.version+1`,
        [userId, dto.bio, dto.availabilityHours],
      );
      await tx.delete(UserSkill, { user: { id: userId } });
      for (const skill of skills)
        await tx.query(
          'INSERT INTO user_skills(user_id,skill_name,level_score,catalog_id,source) VALUES ($1,$2,$3,$4,$5)',
          [
            userId,
            skill.name,
            skill.level * 20,
            skill.skillId,
            actor.id === userId ? 'self' : 'admin',
          ],
        );
    });
    return this.profile(userId);
  }
  async readableSkills(userId: string, actor: AuthenticatedUser) {
    if (!actor?.isActive) throw new ForbiddenException();
    if (actor.id !== userId && actor.systemRole !== SystemRole.ADMIN) {
      const [shared]: unknown[] = await this.db.query(
        `SELECT 1 FROM project_members a JOIN project_members b ON a.project_id=b.project_id JOIN projects p ON p.id=a.project_id WHERE a.user_id=$1 AND b.user_id=$2 AND p.deleted_at IS NULL LIMIT 1`,
        [actor.id, userId],
      );
      if (!shared) throw new ForbiddenException('You can view skills of your project members only');
    }
    return this.skillRows(userId);
  }
  async legacyWrite(
    userId: string,
    actor: AuthenticatedUser,
    operation: 'create' | 'update' | 'delete',
    dto: { skillName?: string; levelScore?: number },
    skillId?: string,
  ) {
    assertSkillEditor(actor, userId);
    const profile = await this.profile(userId);
    const current = skillId ? profile.skills.find((s) => s.id === skillId) : undefined;
    if (operation !== 'create' && !current) throw new NotFoundException('Skill not found');
    const name = (dto.skillName ?? current?.skillName)?.trim();
    if (operation !== 'delete' && !name) throw new BadRequestException('Skill name is required');
    // Non-admins may only use skills already in the catalog (POST /skills is admin-only too).
    const catalog =
      operation === 'delete'
        ? null
        : actor.systemRole === SystemRole.ADMIN
          ? await this.createSkill({ name: name!, category: 'Other' })
          : await this.findCatalogSkill(name!);
    if (operation !== 'delete' && !catalog)
      throw new BadRequestException('Skill is not in the catalog. Ask an admin to add it.');
    const skills = profile.skills
      .filter((s) => s.id !== skillId)
      .map((s) => ({ skillId: s.skillId, level: s.level }));
    if (catalog)
      skills.push({
        skillId: catalog.id,
        level: Math.max(1, Math.round((dto.levelScore ?? current?.levelScore ?? 60) / 20)),
      });
    return this.save(userId, { ...profile, skills }, actor);
  }
  async authorizeProject(projectId: string, actor: AuthenticatedUser, manager = this.db.manager) {
    const [project]: { id: string; name: string }[] = await manager.query(
      'SELECT id,name FROM projects WHERE id=$1 AND deleted_at IS NULL AND archived_at IS NULL',
      [projectId],
    );
    if (!project) throw new NotFoundException('Active project not found');
    const user = await manager.findOneBy(User, { id: actor.id, isActive: true });
    if (!user) throw new ForbiddenException();
    if (user.systemRole !== SystemRole.ADMIN) {
      const member = await manager.findOne(ProjectMember, {
        where: { project: { id: projectId }, user: { id: actor.id } },
        relations: { role: { rolePermissions: { permission: true } } },
      });
      if (!member?.role.rolePermissions.some((r) => r.permission.code === 'project.manage_members'))
        throw new ForbiddenException('Member management permission required');
    }
    return project;
  }
  async candidates(projectId: string, keyword: string, actor: AuthenticatedUser) {
    await this.authorizeProject(projectId, actor);
    if (keyword.trim().length < 2) return [];
    const users: {
      id: string;
      fullName: string;
      email: string;
      username: string;
      bio: string;
      alreadyMember: boolean;
    }[] = await this.db.query(
      `SELECT u.id,u.full_name AS "fullName",u.email,u.username,COALESCE(up.bio,'') AS bio, EXISTS(SELECT 1 FROM project_members pm WHERE pm.project_id=$1 AND pm.user_id=u.id) AS "alreadyMember" FROM users u LEFT JOIN user_profiles up ON up.user_id=u.id WHERE u.is_active=true AND (u.email ILIKE $2 OR u.username ILIKE $2 OR u.full_name ILIKE $2) ORDER BY (lower(u.email)=lower($3)) DESC,u.full_name LIMIT 10`,
      [projectId, '%' + keyword.trim().replace(/[%_\\]/g, '\\$&') + '%', keyword.trim()],
    );
    return Promise.all(users.map(async (u) => ({ ...u, skills: await this.skillRows(u.id) })));
  }
}
