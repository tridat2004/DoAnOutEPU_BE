import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppErrors } from '../../common/exceptions/exception';
import { ensureTask } from '../tasks/ensure-task';
import { UpdateChecklistItemDto } from './checklists.dto';

const MAX_ITEMS = 50;
const COLUMNS = 'id, title, is_done AS "isDone"';
export type ChecklistItem = { id: string; title: string; isDone: boolean };
export type ChecklistProgress = { done: number; total: number };

@Injectable()
export class ChecklistsService {
  constructor(private readonly db: DataSource) {}

  async list(projectId: string, taskId: string): Promise<ChecklistItem[]> {
    await ensureTask(this.db.manager, projectId, taskId);
    return this.db.query(
      `SELECT ${COLUMNS} FROM task_checklist_items WHERE task_id = $1 ORDER BY position, created_at`,
      [taskId],
    );
  }

  async add(projectId: string, taskId: string, title: string): Promise<ChecklistItem> {
    return this.db.transaction(async (tx) => {
      await ensureTask(tx, projectId, taskId, true);
      const [{ count, next }]: { count: number; next: number }[] = await tx.query(
        'SELECT COUNT(*)::int AS count, COALESCE(MAX(position), -1) + 1 AS next FROM task_checklist_items WHERE task_id = $1',
        [taskId],
      );
      if (count >= MAX_ITEMS) throw AppErrors.checklist.tooMany();
      const [created]: ChecklistItem[] = await tx.query(
        `INSERT INTO task_checklist_items(task_id, title, position) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
        [taskId, title, next],
      );
      return created;
    });
  }

  async update(
    projectId: string,
    taskId: string,
    itemId: string,
    dto: UpdateChecklistItemDto,
  ): Promise<ChecklistItem> {
    if (dto.title === undefined && dto.isDone === undefined)
      throw AppErrors.common.validationMessages(['Provide at least one field to update']);
    await ensureTask(this.db.manager, projectId, taskId);
    const [updated]: ChecklistItem[] = await this.db.query(
      `WITH changed AS (
         UPDATE task_checklist_items SET title = COALESCE($3, title), is_done = COALESCE($4, is_done)
         WHERE id = $1 AND task_id = $2 RETURNING ${COLUMNS}
       ) SELECT * FROM changed`,
      [itemId, taskId, dto.title ?? null, dto.isDone ?? null],
    );
    if (!updated) throw AppErrors.checklist.itemNotFound();
    return updated;
  }

  async remove(projectId: string, taskId: string, itemId: string) {
    await ensureTask(this.db.manager, projectId, taskId);
    const rows: unknown[] = await this.db.query(
      'WITH gone AS (DELETE FROM task_checklist_items WHERE id = $1 AND task_id = $2 RETURNING id) SELECT id FROM gone',
      [itemId, taskId],
    );
    if (!rows.length) throw AppErrors.checklist.itemNotFound();
    return { id: itemId };
  }

  async progress(taskIds: string[]): Promise<Map<string, ChecklistProgress>> {
    const rows: (ChecklistProgress & { taskId: string })[] = await this.db.query(
      `SELECT task_id AS "taskId", COUNT(*) FILTER (WHERE is_done)::int AS done, COUNT(*)::int AS total
       FROM task_checklist_items WHERE task_id = ANY($1::uuid[]) GROUP BY task_id`,
      [taskIds],
    );
    return new Map(rows.map(({ taskId, done, total }) => [taskId, { done, total }]));
  }
}
