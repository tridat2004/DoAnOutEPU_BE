import { MigrationInterface, QueryRunner } from 'typeorm';
export class AddRecommendationSnapshots1795300000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE ai_assignment_logs
      ALTER COLUMN final_score TYPE numeric(7,6),
      ADD COLUMN candidates_json jsonb,
      ADD COLUMN algorithm_version varchar(100),
      ADD COLUMN task_updated_at timestamp,
      ADD COLUMN requested_by_user_id uuid,
      ADD COLUMN applied_user_id uuid,
      ADD COLUMN applied_task_updated_at timestamp`);
    await q.query(
      'CREATE INDEX idx_ai_recommendation_latest ON ai_assignment_logs(task_id, created_at DESC)',
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX idx_ai_recommendation_latest');
    await q.query(`ALTER TABLE ai_assignment_logs
      DROP COLUMN candidates_json, DROP COLUMN algorithm_version, DROP COLUMN task_updated_at,
      DROP COLUMN requested_by_user_id, DROP COLUMN applied_user_id, DROP COLUMN applied_task_updated_at,
      ALTER COLUMN final_score TYPE numeric(5,2)`);
  }
}
