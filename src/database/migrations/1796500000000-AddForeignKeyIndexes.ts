import { MigrationInterface, QueryRunner } from 'typeorm';

/** PostgreSQL does not index foreign keys itself; these are the ones that are searched or cascade. */
const INDEXES: [name: string, table: string, column: string][] = [
  ['idx_project_members_user', 'project_members', 'user_id'],
  ['idx_user_skills_catalog', 'user_skills', 'catalog_id'],
  ['idx_skill_aliases_skill', 'skill_aliases', 'skill_id'],
  ['idx_tasks_parent', 'tasks', 'parent_task_id'],
  ['idx_tasks_status', 'tasks', 'status_id'],
  ['idx_board_columns_status', 'board_columns', 'status_id'],
  ['idx_comment_attachments_comment', 'task_comment_attachments', 'comment_id'],
  ['idx_comment_attachments_task', 'task_comment_attachments', 'task_id'],
];

export class AddForeignKeyIndexes1796500000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    for (const [name, table, column] of INDEXES) {
      await q.query(`CREATE INDEX ${name} ON ${table}(${column})`);
    }
  }

  async down(q: QueryRunner) {
    for (const [name] of INDEXES) await q.query(`DROP INDEX ${name}`);
  }
}
