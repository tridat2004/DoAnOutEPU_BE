import { MigrationInterface, QueryRunner } from 'typeorm';
export class AddTaskCapacity1796090000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS start_date date;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS remaining_hours int;
    ALTER TABLE tasks ADD CONSTRAINT ck_task_remaining_hours CHECK(remaining_hours IS NULL OR remaining_hours BETWEEN 0 AND 100000);
    ALTER TABLE tasks ADD CONSTRAINT ck_task_date_order CHECK(start_date IS NULL OR due_date IS NULL OR start_date<=due_date);
    CREATE INDEX IF NOT EXISTS idx_task_schedule_assignee ON tasks(assignee_user_id,due_date) WHERE deleted_at IS NULL;`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      'DROP INDEX IF EXISTS idx_task_schedule_assignee; ALTER TABLE tasks DROP CONSTRAINT ck_task_remaining_hours; ALTER TABLE tasks DROP CONSTRAINT ck_task_date_order; ALTER TABLE tasks DROP COLUMN remaining_hours; ALTER TABLE tasks DROP COLUMN start_date;',
    );
  }
}
