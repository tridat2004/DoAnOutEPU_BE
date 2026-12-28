import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLabelsChecklistsPreferences1796400000000 implements MigrationInterface {
  name = 'AddLabelsChecklistsPreferences1796400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE labels (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name varchar(40) NOT NULL,
        color varchar(7) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_labels_project_name ON labels(project_id, lower(name));
      CREATE TABLE task_labels (
        task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        label_id uuid NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
        PRIMARY KEY (task_id, label_id)
      );
      CREATE INDEX idx_task_labels_label ON task_labels(label_id);

      CREATE TABLE task_checklist_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        title varchar(255) NOT NULL,
        is_done boolean NOT NULL DEFAULT false,
        position int NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_task_checklist_items_task ON task_checklist_items(task_id, position);

      CREATE TABLE notification_preferences (
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type varchar(100) NOT NULL,
        in_app boolean NOT NULL DEFAULT true,
        email boolean NOT NULL DEFAULT false,
        PRIMARY KEY (user_id, type)
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE notification_preferences;
      DROP TABLE task_checklist_items;
      DROP TABLE task_labels;
      DROP TABLE labels;
    `);
  }
}
