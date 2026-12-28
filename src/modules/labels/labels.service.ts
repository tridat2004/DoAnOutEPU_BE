import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppErrors } from '../../common/exceptions/exception';
import { ensureTask } from '../tasks/ensure-task';
import { SaveLabelDto } from './labels.dto';

const MAX_PROJECT_LABELS = 50;
export type Label = { id: string; name: string; color: string };

@Injectable()
export class LabelsService {
  constructor(private readonly db: DataSource) {}

  list(projectId: string): Promise<Label[]> {
    return this.db.query(
      'SELECT id, name, color FROM labels WHERE project_id = $1 ORDER BY lower(name)',
      [projectId],
    );
  }

  async create(projectId: string, { name, color }: SaveLabelDto): Promise<Label> {
    return this.db.transaction(async (tx) => {
      const projects: unknown[] = await tx.query(
        'SELECT 1 FROM projects WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
        [projectId],
      );
      if (!projects.length) throw AppErrors.project.projectNotFound();
      const [{ count }]: { count: number }[] = await tx.query(
        'SELECT COUNT(*)::int AS count FROM labels WHERE project_id = $1',
        [projectId],
      );
      if (count >= MAX_PROJECT_LABELS) throw AppErrors.label.tooMany();
      const [created]: Label[] = await tx.query(
        `INSERT INTO labels(project_id, name, color) VALUES ($1, $2, lower($3))
         ON CONFLICT (project_id, lower(name)) DO NOTHING RETURNING id, name, color`,
        [projectId, name, color],
      );
      if (!created) throw AppErrors.label.nameTaken();
      return created;
    });
  }

  async update(projectId: string, labelId: string, { name, color }: SaveLabelDto): Promise<Label> {
    try {
      const [updated]: Label[] = await this.db.query(
        `WITH changed AS (UPDATE labels SET name = $3, color = lower($4) WHERE id = $1 AND project_id = $2 RETURNING id, name, color)
         SELECT * FROM changed`,
        [labelId, projectId, name, color],
      );
      if (!updated) throw AppErrors.label.notFound();
      return updated;
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw AppErrors.label.nameTaken();
      throw error;
    }
  }

  /** Also takes the label off every task that has it. */
  async remove(projectId: string, labelId: string) {
    const rows: unknown[] = await this.db.query(
      'WITH gone AS (DELETE FROM labels WHERE id = $1 AND project_id = $2 RETURNING id) SELECT id FROM gone',
      [labelId, projectId],
    );
    if (!rows.length) throw AppErrors.label.notFound();
    return { id: labelId };
  }

  async ofTask(projectId: string, taskId: string) {
    await ensureTask(this.db.manager, projectId, taskId);
    return (await this.ofTasks([taskId])).get(taskId) ?? [];
  }

  async setForTask(projectId: string, taskId: string, labelIds: string[]) {
    await this.db.transaction(async (tx) => {
      await ensureTask(tx, projectId, taskId, true);
      const known: unknown[] = await tx.query(
        'SELECT id FROM labels WHERE project_id = $1 AND id = ANY($2::uuid[])',
        [projectId, labelIds],
      );
      if (known.length !== labelIds.length) throw AppErrors.label.notFound();
      await tx.query('DELETE FROM task_labels WHERE task_id = $1', [taskId]);
      await tx.query('INSERT INTO task_labels(task_id, label_id) SELECT $1, unnest($2::uuid[])', [
        taskId,
        labelIds,
      ]);
    });
    return this.ofTask(projectId, taskId);
  }

  async ofTasks(taskIds: string[]): Promise<Map<string, Label[]>> {
    const rows: { taskId: string; labels: Label[] }[] = await this.db.query(
      `SELECT tl.task_id AS "taskId", json_agg(json_build_object('id', l.id, 'name', l.name, 'color', l.color) ORDER BY lower(l.name)) AS labels
       FROM task_labels tl JOIN labels l ON l.id = tl.label_id WHERE tl.task_id = ANY($1::uuid[]) GROUP BY tl.task_id`,
      [taskIds],
    );
    return new Map(rows.map((row) => [row.taskId, row.labels]));
  }
}
