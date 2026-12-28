import { EntityManager } from 'typeorm';
import { AppErrors } from '../../common/exceptions/exception';

/** The task must exist in this project. `lock` makes other writers to the same task wait. */
export async function ensureTask(
  tx: EntityManager,
  projectId: string,
  taskId: string,
  lock = false,
) {
  const rows: unknown[] = await tx.query(
    `SELECT 1 FROM tasks WHERE id = $1 AND project_id = $2 AND deleted_at IS NULL ${lock ? 'FOR UPDATE' : ''}`,
    [taskId, projectId],
  );
  if (!rows.length) throw AppErrors.task.taskNotFound();
}
