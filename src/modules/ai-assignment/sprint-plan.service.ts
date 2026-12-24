import { HttpException, Injectable, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { Readable } from 'stream';
import { HttpService } from '@nestjs/axios';
import { ArrayMaxSize, ArrayUnique, IsArray, IsOptional, IsUUID } from 'class-validator';
import { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';
import { DataSource } from 'typeorm';
import { AppErrors, AppException } from '../../common/exceptions/exception';
import { CapacityService } from '../capacity/capacity.service';
import { allocation, dailyLoad, isDate, todayInVietnam } from '../capacity/capacity.math';

export const SPRINT_PLAN_MAX_TASKS = 20;
const MAX_WINDOW_DAYS = 90;
const DAY = 86400000;

export class SprintPlanDto {
  /** Omit to plan every open, unassigned task (up to 20). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(SPRINT_PLAN_MAX_TASKS)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  taskIds?: string[];
}

type SkillLevel = { skillId: string; name: string; level: number };
type TaskRow = {
  id: string;
  code: string;
  title: string;
  description: string;
  priority: string | null;
  startDate: string | null;
  dueDate: string | null;
  remainingHours: number | null;
  estimatedHours: number | null;
  assigneeId: string | null;
  assigneeName: string | null;
};
type MemberRow = { id: string; fullName: string; role: string; weeklyHours: number };
type AgentAssignment = {
  taskId: string;
  userId: string | null;
  reason: string;
  skillFit: number | null;
  warnings: string[];
};
type AgentResponse = {
  assignments: AgentAssignment[];
  summary: string;
  memberLoads: unknown[];
  trace: unknown[];
  completedByAgent: boolean;
  steps: number;
  model: string;
};

const AGENT_TIMEOUT_MS = 180000;

type PlanContext = {
  payload: object;
  tasks: TaskRow[];
  members: MemberRow[];
  window: { start: string; end: string };
};
type StreamEvent = { type: string; data?: unknown; status?: unknown; detail?: unknown };

function parseEvent(line: string): StreamEvent | null {
  try {
    const event = JSON.parse(line) as StreamEvent;
    return event && typeof event.type === 'string' ? event : null;
  } catch {
    return null;
  }
}

/** Maps an AI-service HTTP status to a fixed, user-safe error. */
function errorForStatus(status: number): AppException {
  if (status === 504) return AppErrors.sprintAgent.timeout();
  if (status === 429) return AppErrors.sprintAgent.busy();
  if (status === 502 || status === 422) return AppErrors.sprintAgent.invalidResult();
  return AppErrors.sprintAgent.unavailable();
}

const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Planning window: from today (or the earliest start) to the latest due date, capped at 90 days. */
export function planningWindow(
  tasks: { startDate: string | null; dueDate: string | null }[],
  today = todayInVietnam(),
) {
  const starts = tasks
    .map((t) => t.startDate)
    .filter(isDate)
    .sort();
  const dues = tasks
    .map((t) => t.dueDate)
    .filter(isDate)
    .sort();
  const start = starts[0] && starts[0] > today ? starts[0] : today;
  let end = dues.at(-1) && dues.at(-1)! >= start ? dues.at(-1)! : addDays(start, 13);
  if (Date.parse(end) - Date.parse(start) > MAX_WINDOW_DAYS * DAY)
    end = addDays(start, MAX_WINDOW_DAYS);
  return { start, end };
}

/** The agent output must reference exactly the tasks and members we sent; anything else is rejected. */
export function validateAgentPlan(
  raw: unknown,
  taskIds: string[],
  memberIds: string[],
): AgentResponse | null {
  const plan = raw as AgentResponse | null;
  if (!plan || !Array.isArray(plan.assignments) || plan.assignments.length !== taskIds.length)
    return null;
  const tasks = new Set(taskIds),
    members = new Set(memberIds),
    seen = new Set<string>();
  for (const a of plan.assignments) {
    if (!a || !tasks.has(a.taskId) || seen.has(a.taskId)) return null;
    if (a.userId !== null && !members.has(a.userId)) return null;
    seen.add(a.taskId);
  }
  return plan;
}

@Injectable()
export class SprintPlanService {
  private readonly logger = new Logger(SprintPlanService.name);
  private readonly running = new Set<string>();

  constructor(
    private readonly db: DataSource,
    private readonly http: HttpService,
    private readonly capacity: CapacityService,
  ) {}

  private baseUrl() {
    const baseUrl = process.env.AI_AGENT_BASE_URL?.replace(/\/$/, '');
    if (!baseUrl) throw AppErrors.sprintAgent.notConfigured();
    return baseUrl;
  }

  /** One agent run per project at a time: runs are slow and spend model quota. Returns the release function. */
  private acquire(projectId: string) {
    if (this.running.has(projectId)) throw AppErrors.sprintAgent.busy();
    this.running.add(projectId);
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.running.delete(projectId);
      }
    };
  }

  async plan(projectId: string, dto: SprintPlanDto) {
    const baseUrl = this.baseUrl();
    const release = this.acquire(projectId);
    try {
      const context = await this.prepare(projectId, dto);
      let raw: unknown;
      try {
        const response = await firstValueFrom(
          this.http.post(`${baseUrl}/api/v1/sprint-plan`, context.payload, {
            timeout: AGENT_TIMEOUT_MS,
            maxContentLength: 500000,
          }),
        );
        raw = response.data;
      } catch (error) {
        throw this.mapError(error);
      }
      return this.finish(raw, context);
    } finally {
      release();
    }
  }

  /**
   * Streams the agent's progress to the client as NDJSON (one JSON event per line):
   * `thinking` and `step` events are relayed as they happen; the last line is either
   * `result` (validated and enriched exactly like `plan()`) or `error` (AppErrors code).
   * Closing the connection aborts the upstream run so no more model calls are made.
   */
  async stream(projectId: string, dto: SprintPlanDto, res: Response) {
    const baseUrl = this.baseUrl();
    const release = this.acquire(projectId);
    let context: PlanContext;
    try {
      context = await this.prepare(projectId, dto); // errors here become normal JSON error responses
    } catch (error) {
      release();
      throw error;
    }

    const abort = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, AGENT_TIMEOUT_MS);
    res.on('close', () => abort.abort());
    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    const send = (event: object) => {
      if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
    };
    const sendError = (error: HttpException) => {
      const body = error.getResponse() as { error?: string; message?: string };
      send({ type: 'error', status: error.getStatus(), error: body.error, message: body.message });
    };

    let finished = false;
    try {
      const response = await firstValueFrom(
        this.http.post<Readable>(`${baseUrl}/api/v1/sprint-plan/stream`, context.payload, {
          responseType: 'stream',
          signal: abort.signal,
        }),
      );
      response.data.setEncoding('utf8'); // keeps multi-byte characters intact across chunks
      let buffer = '';
      for await (const chunk of response.data as AsyncIterable<string>) {
        buffer += chunk;
        let newline: number;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (!line || finished) continue;
          const event = parseEvent(line);
          if (!event) {
            sendError(AppErrors.sprintAgent.invalidResult());
            finished = true;
          } else if (event.type === 'thinking' || event.type === 'step') {
            send(event);
          } else if (event.type === 'result') {
            send({ type: 'result', data: this.finish(event.data, context) });
            finished = true;
          } else if (event.type === 'error') {
            this.logger.warn(
              `Sprint agent stream error: status=${String(event.status)} detail=${String(event.detail).slice(0, 300)}`,
            );
            sendError(errorForStatus(Number(event.status)));
            finished = true;
          }
        }
      }
      // The agent stopped without a plan; say so instead of leaving the client waiting.
      if (!finished) sendError(AppErrors.sprintAgent.unavailable());
    } catch (error) {
      if (timedOut) sendError(AppErrors.sprintAgent.timeout());
      else if (!res.writableEnded && !res.destroyed) sendError(this.mapError(error));
    } finally {
      clearTimeout(timer);
      release();
      res.end();
    }
  }

  private async prepare(projectId: string, dto: SprintPlanDto): Promise<PlanContext> {
    const [project]: { name: string }[] = await this.db.query(
      'SELECT name FROM projects WHERE id=$1 AND deleted_at IS NULL AND archived_at IS NULL',
      [projectId],
    );
    if (!project) throw AppErrors.sprintAgent.noTasks();

    const tasks: TaskRow[] = await this.db.query(
      `
      SELECT t.id,t.task_code AS code,t.title,COALESCE(t.description,'') AS description,pr.code AS priority,
        t.start_date::text AS "startDate",t.due_date::text AS "dueDate",t.remaining_hours AS "remainingHours",
        t.estimated_hours AS "estimatedHours",t.assignee_user_id AS "assigneeId",u.full_name AS "assigneeName"
      FROM tasks t JOIN task_statuses s ON s.id=t.status_id LEFT JOIN priorities pr ON pr.id=t.priority_id
      LEFT JOIN users u ON u.id=t.assignee_user_id
      WHERE t.project_id=$1 AND t.deleted_at IS NULL AND NOT s.is_done
        AND (CASE WHEN $2::uuid[] IS NULL THEN t.assignee_user_id IS NULL ELSE t.id=ANY($2::uuid[]) END)
      ORDER BY COALESCE(pr.weight,0) DESC,t.due_date NULLS LAST,t.task_code LIMIT $3`,
      [projectId, dto.taskIds?.length ? dto.taskIds : null, SPRINT_PLAN_MAX_TASKS],
    );
    if (!tasks.length) throw AppErrors.sprintAgent.noTasks();

    // Same eligibility as single-task recommendations: active members who can work on tasks.
    const members: MemberRow[] = await this.db.query(
      `
      SELECT u.id,u.full_name AS "fullName",r.name AS role,COALESCE(up.availability_hours,40)::float AS "weeklyHours"
      FROM project_members pm JOIN users u ON u.id=pm.user_id JOIN roles r ON r.id=pm.role_id
      LEFT JOIN user_profiles up ON up.user_id=u.id
      WHERE pm.project_id=$1 AND u.is_active=true AND (u.system_role='ADMIN' OR EXISTS (
        SELECT 1 FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id WHERE rp.role_id=pm.role_id AND p.code='task.update'))
      ORDER BY u.full_name`,
      [projectId],
    );
    if (!members.length) throw AppErrors.sprintAgent.noMembers();

    const taskIds = tasks.map((t) => t.id),
      memberIds = members.map((m) => m.id);
    const requirements: (SkillLevel & { taskId: string })[] = await this.db.query(
      `
      SELECT ts.task_id AS "taskId",s.id AS "skillId",s.name,ts.required_level AS level
      FROM task_skills ts JOIN skills s ON s.id=ts.skill_id WHERE ts.task_id=ANY($1::uuid[]) ORDER BY s.name`,
      [taskIds],
    );
    const skills: (SkillLevel & { userId: string })[] = await this.db.query(
      `
      SELECT us.user_id AS "userId",s.id AS "skillId",s.name,GREATEST(1,LEAST(5,ROUND(MAX(us.level_score)/20.0)))::int AS level
      FROM user_skills us JOIN skills s ON s.id=us.catalog_id WHERE us.user_id=ANY($1::uuid[]) GROUP BY us.user_id,s.id,s.name`,
      [memberIds],
    );
    // Exclude the tasks being planned so re-planning an assigned task does not count it twice.
    const work = await this.capacity.openWork(memberIds, taskIds);
    const window = planningWindow(tasks);

    const payload = {
      projectName: project.name,
      startDate: window.start,
      endDate: window.end,
      tasks: tasks.map((t) => {
        const effort = t.remainingHours ?? t.estimatedHours;
        const a = allocation(t);
        return {
          id: t.id,
          code: t.code,
          title: t.title.slice(0, 255),
          description: plainText(t.description).slice(0, 2000),
          priority: t.priority,
          hours: effort == null ? null : Number(effort),
          startDate: t.startDate,
          dueDate: t.dueDate,
          allocation: a.known
            ? { days: a.days.slice(0, 120), hoursPerDay: Math.round(a.hours * 100) / 100 }
            : null,
          requiredSkills: requirements
            .filter((r) => r.taskId === t.id)
            .map(({ skillId, name, level }) => ({ skillId, name, level })),
          currentAssigneeId: t.assigneeId && memberIds.includes(t.assigneeId) ? t.assigneeId : null,
        };
      }),
      members: members.map((m) => {
        const own = work.filter((w) => w.userId === m.id);
        return {
          id: m.id,
          fullName: m.fullName,
          role: m.role,
          weeklyHours: Number(m.weeklyHours),
          openTasks: own.length,
          skills: skills
            .filter((s) => s.userId === m.id)
            .map(({ skillId, name, level }) => ({ skillId, name, level })),
          dailyLoad: dailyLoad(own, window.start, window.end),
        };
      }),
    };

    return { payload, tasks, members, window };
  }

  /** Validates the agent output against what was sent and adds names for the UI. Throws invalidResult otherwise. */
  private finish(raw: unknown, { tasks, members, window }: PlanContext) {
    const taskIds = tasks.map((t) => t.id),
      memberIds = members.map((m) => m.id);
    const plan = validateAgentPlan(raw, taskIds, memberIds);
    if (!plan) {
      this.logger.warn('Sprint agent returned a plan that does not match the tasks/members sent');
      throw AppErrors.sprintAgent.invalidResult();
    }

    const taskById = new Map(tasks.map((t) => [t.id, t])),
      nameById = new Map(members.map((m) => [m.id, m.fullName]));
    return {
      summary: plan.summary,
      completedByAgent: plan.completedByAgent,
      steps: plan.steps,
      model: plan.model,
      window,
      memberLoads: plan.memberLoads,
      trace: plan.trace,
      assignments: plan.assignments.map((a) => {
        const t = taskById.get(a.taskId)!;
        return {
          ...a,
          taskCode: t.code,
          title: t.title,
          fullName: a.userId ? (nameById.get(a.userId) ?? null) : null,
          currentAssignee: t.assigneeId ? { id: t.assigneeId, fullName: t.assigneeName } : null,
        };
      }),
    };
  }

  private mapError(error: unknown): HttpException {
    if (error instanceof HttpException) return error;
    if (!isAxiosError(error)) return AppErrors.sprintAgent.unavailable();
    const status = error.response?.status ?? 0;
    this.logger.warn(
      `Sprint agent upstream error: status=${status || 'none'} code=${error.code ?? 'none'} detail=${describeBody(error.response?.data)}`,
    );
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
      return AppErrors.sprintAgent.timeout();
    return errorForStatus(status);
  }
}

/** A streamed error body is a socket, which cannot be turned into JSON. */
function describeBody(data: unknown): string {
  if (data instanceof Readable) {
    data.destroy();
    return '(stream)';
  }
  return JSON.stringify(data ?? null).slice(0, 500);
}
