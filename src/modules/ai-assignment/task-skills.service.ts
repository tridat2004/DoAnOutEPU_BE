import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { DataSource, EntityManager } from 'typeorm';
import { firstValueFrom } from 'rxjs';
import { isAxiosError } from 'axios';
import { createHash } from 'crypto';
import { User } from '../users/entities/user.entity';
import { SystemRole } from '../auth/constants/system-role.constant';
import { TalentService } from '../talent/talent.service';
import { SkillChoiceDto } from '../talent/talent.dto';
import { SaveTaskSkillsDto, SuggestTaskSkillsDto } from './task-skills.dto';

type TaskContent = { title: string; description: string | null };
export const contentVersion = (task: TaskContent) =>
  createHash('sha256')
    .update(JSON.stringify([task.title, task.description ?? '']))
    .digest('hex');
export function validateSuggestions(value: unknown, catalog: { id: string }[]): SkillChoiceDto[] {
  const skills = (value as { skills?: unknown })?.skills;
  const isValid = (s: Partial<SkillChoiceDto> | null) =>
    !!s &&
    typeof s === 'object' &&
    catalog.some((c) => c.id === s.skillId) &&
    Number.isInteger(s.level) &&
    s.level! >= 1 &&
    s.level! <= 5;
  if (
    !Array.isArray(skills) ||
    skills.length > 20 ||
    !skills.every(isValid) ||
    new Set((skills as SkillChoiceDto[]).map((s) => s.skillId)).size !== skills.length
  )
    throw new BadGatewayException('Invalid task skills from AI');
  return (skills as SkillChoiceDto[]).map((s) => ({ skillId: s.skillId, level: s.level }));
}
@Injectable()
export class TaskSkillsService {
  private readonly pending = new Set<string>();
  constructor(
    private readonly db: DataSource,
    private readonly http: HttpService,
    private readonly talent: TalentService,
  ) {}

  async authorize(tx: EntityManager, projectId: string, userId: string, permissions: string[]) {
    const user = await tx.findOneBy(User, { id: userId, isActive: true });
    if (!user) throw new ForbiddenException('Active account required');
    if (user.systemRole === SystemRole.ADMIN) return;
    const rows: unknown[] = await tx.query(
      `SELECT 1 FROM project_members pm
      JOIN role_permissions rp ON rp.role_id=pm.role_id JOIN permissions p ON p.id=rp.permission_id
      WHERE pm.project_id=$1 AND pm.user_id=$2 AND p.code=ANY($3::text[]) LIMIT 1`,
      [projectId, userId, permissions],
    );
    if (!rows.length) throw new ForbiddenException('Task permission required');
  }
  async task(tx: EntityManager, projectId: string, taskId: string, lock = false) {
    const [task]: (TaskContent & { id: string })[] = await tx.query(
      `SELECT t.id,t.title,t.description FROM tasks t
      JOIN projects p ON p.id=t.project_id WHERE t.id=$1 AND t.project_id=$2
      AND t.deleted_at IS NULL AND p.deleted_at IS NULL AND p.archived_at IS NULL` +
        (lock ? ' FOR UPDATE OF t' : ''),
      [taskId, projectId],
    );
    if (!task) throw new NotFoundException('Active task not found');
    return task;
  }
  async readState(tx: EntityManager, taskId: string, task: TaskContent) {
    const [state]: { revision: number; content_hash: string | null }[] = await tx.query(
      'SELECT * FROM task_skill_state WHERE task_id=$1',
      [taskId],
    );
    const skills: (SkillChoiceDto & { name: string })[] = await tx.query(
      `SELECT ts.skill_id AS "skillId",ts.required_level AS level,s.name
      FROM task_skills ts JOIN skills s ON s.id=ts.skill_id WHERE ts.task_id=$1 ORDER BY s.name`,
      [taskId],
    );
    const hash = contentVersion(task);
    return {
      skills,
      revision: state?.revision ?? 0,
      contentVersion: hash,
      confirmed: !!state?.content_hash,
      stale: !!state?.content_hash && state.content_hash !== hash,
    };
  }
  async get(projectId: string, taskId: string, userId: string) {
    return this.db.transaction('REPEATABLE READ', async (tx) => {
      await this.authorize(tx, projectId, userId, ['task.view', 'task.assign', 'task.update']);
      return this.readState(tx, taskId, await this.task(tx, projectId, taskId));
    });
  }
  async save(projectId: string, taskId: string, userId: string, dto: SaveTaskSkillsDto) {
    return this.db.transaction(async (tx) => {
      await this.authorize(tx, projectId, userId, ['task.assign']);
      const task = await this.task(tx, projectId, taskId, true);
      const current = await this.readState(tx, taskId, task);
      if (current.contentVersion !== dto.contentVersion || current.revision !== dto.revision)
        throw new ConflictException(
          'Task or skill requirements changed. Reload and review before saving.',
        );
      await this.talent.validateSkills(dto.skills, tx);
      await tx.query('DELETE FROM task_skills WHERE task_id=$1', [taskId]);
      for (const s of dto.skills)
        await tx.query(
          'INSERT INTO task_skills(task_id,skill_id,required_level) VALUES($1,$2,$3)',
          [taskId, s.skillId, s.level],
        );
      await tx.query(
        `INSERT INTO task_skill_state(task_id,content_hash,revision,confirmed_by) VALUES($1,$2,1,$3)
        ON CONFLICT(task_id) DO UPDATE SET content_hash=$2,revision=task_skill_state.revision+1,confirmed_by=$3`,
        [taskId, current.contentVersion, userId],
      );
      // Existing recommendation concurrency token also changes when requirements change.
      await tx.query(
        `UPDATE tasks SET updated_at=GREATEST(date_trunc('milliseconds',clock_timestamp()),updated_at+interval '1 millisecond') WHERE id=$1`,
        [taskId],
      );
      return this.readState(tx, taskId, task);
    });
  }
  async suggest(projectId: string, taskId: string, userId: string, dto: SuggestTaskSkillsDto) {
    await this.authorize(this.db.manager, projectId, userId, ['task.assign']);
    const task = await this.task(this.db.manager, projectId, taskId);
    if (contentVersion(task) !== dto.contentVersion)
      throw new ConflictException('Task changed. Reload before requesting skills.');
    // Reviewed skills only, and only the fields the AI sees: other catalog edits must not drop cached suggestions.
    const catalog = (await this.talent.catalog())
      .filter((s) => s.status === 'approved')
      .map(({ id, name, aliases }) => ({ id, name, aliases: [...aliases].sort() }));
    if (catalog.length > 1000)
      throw new ServiceUnavailableException(
        'Skill catalog is too large for AI extraction. Choose skills manually.',
      );
    const key = createHash('sha256')
      .update(
        JSON.stringify([
          'task-skills-v2',
          process.env.AI_TASK_SKILLS_VERSION ?? '1',
          dto.contentVersion,
          catalog,
        ]),
      )
      .digest('hex');
    if (this.pending.has(taskId))
      throw new HttpException('Task skills are already being analyzed.', 429);
    this.pending.add(taskId);
    try {
      const [cached]: { suggestions_key: string | null; suggestions_json: unknown }[] =
        await this.db.query(
          'SELECT suggestions_key,suggestions_json FROM task_skill_state WHERE task_id=$1',
          [taskId],
        );
      let skills: SkillChoiceDto[];
      const hit = !dto.force && cached?.suggestions_key === key;
      if (hit) skills = validateSuggestions({ skills: cached.suggestions_json }, catalog);
      else {
        const base = process.env.AI_AGENT_BASE_URL;
        if (!base)
          throw new ServiceUnavailableException('AI is not configured. Choose skills manually.');
        const response = await firstValueFrom(
          this.http.post(
            `${base.replace(/\/$/, '')}/api/v1/task-skills/extract`,
            {
              title: task.title,
              description: (task.description ?? '').slice(0, 12000),
              catalog,
            },
            { timeout: 75000, maxContentLength: 20000 },
          ),
        );
        skills = validateSuggestions(response.data, catalog);
      }
      return await this.db.transaction(async (tx) => {
        await this.authorize(tx, projectId, userId, ['task.assign']);
        const fresh = await this.task(tx, projectId, taskId, true);
        if (contentVersion(fresh) !== dto.contentVersion)
          throw new ConflictException('Task changed during analysis. Please try again.');
        await tx.query(
          `INSERT INTO task_skill_state(task_id,suggestions_key,suggestions_json) VALUES($1,$2,$3)
          ON CONFLICT(task_id) DO UPDATE SET suggestions_key=$2,suggestions_json=$3`,
          [taskId, key, JSON.stringify(skills)],
        );
        const state = await this.readState(tx, taskId, fresh);
        return {
          skills,
          contentVersion: state.contentVersion,
          revision: state.revision,
          cached: !!hit,
        };
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (
        isAxiosError(error) &&
        (['ECONNABORTED', 'ETIMEDOUT'].includes(error.code ?? '') || error.response?.status === 504)
      )
        throw new GatewayTimeoutException(
          'Skill analysis timed out. You can select skills manually.',
        );
      if (isAxiosError(error) && error.response?.status === 429)
        throw new HttpException('AI is busy. Try again later or choose skills manually.', 429);
      throw new ServiceUnavailableException(
        'AI skill analysis is unavailable. Choose skills manually.',
      );
    } finally {
      this.pending.delete(taskId);
    }
  }
}
