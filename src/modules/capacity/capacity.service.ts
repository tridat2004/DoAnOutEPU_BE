import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { createHash } from 'crypto';
import { AppException } from '../../common/exceptions/exception';
import { forecast, isDate, ScheduledWork, todayInVietnam } from './capacity.math';

type ProjectWork = {
  id: string;
  title: string;
  description: string | null;
  startDate: string | null;
  dueDate: string | null;
  content_hash: string | null;
};

@Injectable()
export class CapacityService {
  constructor(private readonly db: DataSource) {}
  async authorize(projectId: string, userId: string, permission: string, tx = this.db.manager) {
    const [project]: { id: string; startDate: string | null; endDate: string | null }[] =
      await tx.query(
        `SELECT p.id,p.start_date::text AS "startDate",p.end_date::text AS "endDate" FROM projects p JOIN users u ON u.id=$2 AND u.is_active=true
   WHERE p.id=$1 AND p.deleted_at IS NULL AND p.archived_at IS NULL AND (u.system_role='ADMIN' OR EXISTS(
    SELECT 1 FROM project_members pm JOIN role_permissions rp ON rp.role_id=pm.role_id JOIN permissions pe ON pe.id=rp.permission_id
    WHERE pm.project_id=p.id AND pm.user_id=u.id AND pe.code=$3))`,
        [projectId, userId, permission],
      );
    if (!project) throw new ForbiddenException('Active project permission required');
    return project;
  }
  validate(work: ScheduledWork) {
    if (work.startDate != null && !isDate(work.startDate))
      throw new BadRequestException('Start date must be YYYY-MM-DD');
    if (work.dueDate != null && !isDate(work.dueDate))
      throw new BadRequestException('Due date must be YYYY-MM-DD');
    if (work.startDate && work.dueDate && work.startDate > work.dueDate)
      throw new BadRequestException('Due date must be on or after start date');
  }
  /** Open, scheduled-or-not work assigned to these users across all active projects. */
  openWork(
    userIds: string[],
    excludeTaskIds: string[] = [],
    tx = this.db.manager,
  ): Promise<(ScheduledWork & { userId: string })[]> {
    return tx.query(
      `SELECT t.assignee_user_id AS "userId",t.start_date::text AS "startDate",t.due_date::text AS "dueDate",t.remaining_hours AS "remainingHours",t.estimated_hours AS "estimatedHours"
    FROM tasks t JOIN projects p ON p.id=t.project_id JOIN task_statuses s ON s.id=t.status_id
    WHERE t.assignee_user_id=ANY($1::uuid[]) AND NOT (t.id=ANY($2::uuid[])) AND t.deleted_at IS NULL
      AND p.deleted_at IS NULL AND p.archived_at IS NULL AND NOT s.is_done`,
      [userIds, excludeTaskIds],
    );
  }
  async forecasts(
    userIds: string[],
    start: string | null | undefined,
    end: string | null | undefined,
    incoming?: ScheduledWork,
    excludeTaskId?: string,
    tx = this.db.manager,
  ) {
    if (!userIds.length) return new Map<string, ReturnType<typeof forecast>>();
    const profiles: { id: string; hours: number }[] = await tx.query(
      'SELECT u.id,COALESCE(p.availability_hours,40) AS hours FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=ANY($1::uuid[])',
      [userIds],
    );
    const work = await this.openWork(userIds, excludeTaskId ? [excludeTaskId] : [], tx);
    return new Map(
      profiles.map((p) => [
        p.id,
        forecast(
          p.hours,
          work.filter((t) => t.userId === p.id),
          start,
          end,
          incoming,
        ),
      ]),
    );
  }
  async check(
    userId: string,
    task: ScheduledWork,
    taskId: string | undefined,
    allowOverload: boolean | undefined,
    tx: EntityManager,
  ) {
    this.validate(task);
    // A row-version write serializes allocations and invalidates stale SERIALIZABLE snapshots.
    await tx.query('UPDATE users SET id=id WHERE id=$1 RETURNING id', [userId]);
    const result = (
      await this.forecasts([userId], task.startDate, task.dueDate, task, taskId, tx)
    ).get(userId)!;
    if (result.overbookedDays > 0 && !allowOverload)
      throw new AppException({
        statusCode: 409,
        error: 'CAPACITY_OVERLOAD',
        message: `This allocation exceeds capacity on ${result.overbookedDays} working days by about ${result.overloadHours} hours. Review the schedule and explicitly confirm if you want to proceed.`,
      });
    return result;
  }
  async preview(
    projectId: string,
    taskId: string,
    userId: string,
    changes: ScheduledWork & { assigneeUserId?: string | null },
  ) {
    await this.authorize(projectId, userId, 'task.update');
    const [task]: (ScheduledWork & { id: string; assigneeUserId: string | null })[] =
      await this.db.query(
        `SELECT t.id,t.start_date::text AS "startDate",t.due_date::text AS "dueDate",t.remaining_hours AS "remainingHours",t.estimated_hours AS "estimatedHours",t.assignee_user_id AS "assigneeUserId"
    FROM tasks t WHERE t.id=$1 AND t.project_id=$2 AND t.deleted_at IS NULL`,
        [taskId, projectId],
      );
    if (!task) throw new NotFoundException('Task not found');
    const next = { ...task, ...changes };
    this.validate(next);
    if (!next.assigneeUserId)
      return { capacity: null, message: 'Choose an assignee to preview capacity.' };
    const [member]: unknown[] = await this.db.query(
      'SELECT 1 FROM project_members pm JOIN users u ON u.id=pm.user_id AND u.is_active=true WHERE pm.project_id=$1 AND pm.user_id=$2',
      [projectId, next.assigneeUserId],
    );
    if (!member) throw new BadRequestException('Assignee must be an active project member');
    return {
      capacity: (
        await this.forecasts([next.assigneeUserId], next.startDate, next.dueDate, next, taskId)
      ).get(next.assigneeUserId),
    };
  }
  async memberSuggestions(projectId: string, userId: string) {
    const project = await this.authorize(projectId, userId, 'project.manage_members');
    const tasks: ProjectWork[] = await this.db.query(
      `SELECT t.id,t.title,t.description,t.start_date::text AS "startDate",t.due_date::text AS "dueDate",st.content_hash
    FROM tasks t JOIN task_statuses status ON status.id=t.status_id LEFT JOIN task_skill_state st ON st.task_id=t.id
    WHERE t.project_id=$1 AND t.deleted_at IS NULL AND NOT status.is_done`,
      [projectId],
    );
    const current = tasks.filter(
      (t) =>
        t.content_hash ===
        createHash('sha256')
          .update(JSON.stringify([t.title, t.description ?? '']))
          .digest('hex'),
    );
    const requirements: { skillId: string; name: string; level: number }[] = current.length
      ? await this.db.query(
          `SELECT s.id AS "skillId",s.name,MAX(ts.required_level)::int AS level FROM task_skills ts JOIN skills s ON s.id=ts.skill_id WHERE ts.task_id=ANY($1::uuid[]) GROUP BY s.id`,
          [current.map((t) => t.id)],
        )
      : [];
    const start =
      project.startDate ??
      (tasks.length && tasks.every((t) => t.startDate)
        ? tasks.map((t) => t.startDate).sort()[0]
        : null);
    const end =
      project.endDate ??
      (tasks.length && tasks.every((t) => t.dueDate)
        ? tasks
            .map((t) => t.dueDate)
            .sort()
            .at(-1)
        : null);
    if (!requirements.length)
      return {
        requirements,
        candidates: [],
        startDate: start,
        endDate: end,
        incompleteTasks: tasks.length - current.length,
        message: 'Confirm required skills on project tasks to get member suggestions.',
      };
    const candidates: {
      id: string;
      fullName: string;
      email: string;
      username: string;
      bio: string;
      skills: { skillId: string; skillName: string; levelScore: number }[];
    }[] = await this.db.query(
      `
    SELECT u.id,u.full_name AS "fullName",u.email,u.username,COALESCE(p.bio,'') AS bio,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('skillId',x.catalog_id,'skillName',s.name,'levelScore',x.score)) FROM
      (SELECT catalog_id,MAX(level_score) AS score FROM user_skills WHERE user_id=u.id GROUP BY catalog_id) x JOIN skills s ON s.id=x.catalog_id),'[]'::jsonb) AS skills
    FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.is_active=true
    AND NOT EXISTS(SELECT 1 FROM project_members pm WHERE pm.project_id=$1 AND pm.user_id=u.id)
    AND EXISTS(SELECT 1 FROM user_skills us WHERE us.user_id=u.id AND us.catalog_id=ANY($2::uuid[])) ORDER BY u.id
  `,
      [projectId, requirements.map((s) => s.skillId)],
    );
    const capacities = await this.forecasts(
      candidates.map((c) => c.id),
      start,
      end,
    );
    const ranked = candidates
      .map((c) => {
        const matched = requirements.filter((r) => c.skills.some((s) => s.skillId === r.skillId));
        const skillScore =
          requirements.reduce(
            (sum, r) =>
              sum +
              Math.min(
                1,
                (c.skills.find((s) => s.skillId === r.skillId)?.levelScore ?? 0) / (r.level * 20),
              ),
            0,
          ) / requirements.length;
        const capacity = capacities.get(c.id)!;
        const availability =
          capacity.status !== 'known'
            ? 0.25
            : capacity.overbookedDays > 0
              ? 0
              : capacity.capacityHours > 0
                ? Math.min(1, capacity.availableHours / capacity.capacityHours)
                : 0;
        const score = skillScore * 0.8 + availability * 0.2;
        return {
          ...c,
          skills: c.skills.map((s) => ({
            ...s,
            id: s.skillId,
            level: Math.max(1, Math.min(5, Math.round(s.levelScore / 20))),
            source: 'profile',
            category: '',
          })),
          alreadyMember: false,
          skillScore,
          score,
          matchedSkills: matched.map((r) => r.name),
          requiredSkillCount: requirements.length,
          capacity,
          reason: `Matches ${matched.length}/${requirements.length} required skills. ${capacity.status === 'unknown' ? 'Dates are missing or outside the supported forecast range; availability is unknown.' : capacity.overbookedDays > 0 ? 'Existing work exceeds capacity during this period.' : capacity.availableHours + ' estimated hours available in this period.'}`,
        };
      })
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    return {
      requirements,
      candidates: ranked.slice(0, 5),
      startDate: start,
      endDate: end,
      incompleteTasks: tasks.length - current.length,
      message:
        'Adding a member does not allocate project tasks. Capacity is estimated across active projects.',
    };
  }
  async summary(projectId: string, userId: string) {
    await this.authorize(projectId, userId, 'project.view');
    const start = todayInVietnam(),
      end = new Date(Date.parse(start) + 13 * 86400000).toISOString().slice(0, 10);
    const members: { id: string; fullName: string }[] = await this.db.query(
      'SELECT u.id,u.full_name AS "fullName" FROM project_members pm JOIN users u ON u.id=pm.user_id AND u.is_active=true WHERE pm.project_id=$1',
      [projectId],
    );
    const loads = await this.forecasts(
      members.map((m) => m.id),
      start,
      end,
    );
    const [counts]: { unassigned: number; overdue: number; missingSchedule: number }[] =
      await this.db.query(
        `SELECT COUNT(*) FILTER(WHERE t.assignee_user_id IS NULL)::int AS unassigned,
    COUNT(*) FILTER(WHERE t.due_date<$2::date)::int AS overdue,
    COUNT(*) FILTER(WHERE t.start_date IS NULL OR t.due_date IS NULL OR COALESCE(t.remaining_hours,t.estimated_hours) IS NULL)::int AS "missingSchedule"
    FROM tasks t JOIN task_statuses s ON s.id=t.status_id WHERE t.project_id=$1 AND t.deleted_at IS NULL AND NOT s.is_done`,
        [projectId, start],
      );
    return {
      startDate: start,
      endDate: end,
      ...counts,
      members: members.map((m) => ({ ...m, capacity: loads.get(m.id) })),
    };
  }
}
