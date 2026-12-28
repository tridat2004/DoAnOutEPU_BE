import { MigrationInterface, QueryRunner } from 'typeorm';
export class AddTaskSkills1796086400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE ai_assignment_logs ADD COLUMN IF NOT EXISTS requirements_revision int;
      CREATE TABLE task_skill_state (
        task_id uuid PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
        content_hash varchar(64), revision int NOT NULL DEFAULT 0,
        confirmed_by uuid REFERENCES users(id) ON DELETE SET NULL,
        suggestions_key varchar(64), suggestions_json jsonb
      );
      CREATE TABLE task_skills (
        task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        skill_id uuid NOT NULL REFERENCES skills(id) ON DELETE RESTRICT,
        required_level int NOT NULL CHECK(required_level BETWEEN 1 AND 5),
        PRIMARY KEY(task_id,skill_id)
      );
      CREATE INDEX idx_task_skills_skill ON task_skills(skill_id);
      INSERT INTO skills(name,category) VALUES ('Authentication','Backend'),('Authorization','Backend'),
        ('API design','Backend'),('Database design','Data'),('UI design','Design')
        ON CONFLICT DO NOTHING;
      INSERT INTO skill_aliases(alias,skill_id) SELECT lower(name),id FROM skills ON CONFLICT DO NOTHING;
    `);
  }
  async down(q: QueryRunner): Promise<void> {
    // Catalog additions are deliberately retained: user profiles may already reference them.
    await q.query(
      'DROP TABLE task_skills; DROP TABLE task_skill_state; ALTER TABLE ai_assignment_logs DROP COLUMN requirements_revision;',
    );
  }
}
