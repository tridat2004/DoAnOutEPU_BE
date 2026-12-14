import { MigrationInterface, QueryRunner } from 'typeorm';

/** AI assignee suggestions (task.assign) are a manager tool; members keep manual assignment via task.update. */
export class RestrictAiAssignToManagers1796100000000 implements MigrationInterface {
  name = 'RestrictAiAssignToManagers1796100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM "role_permissions" rp
      USING "roles" r, "permissions" p
      WHERE rp."role_id" = r."id" AND rp."permission_id" = p."id"
        AND r."code" = 'member' AND p."code" = 'task.assign'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("id", "created_at", "updated_at", "role_id", "permission_id")
      SELECT gen_random_uuid(), now(), now(), r."id", p."id"
      FROM "roles" r CROSS JOIN "permissions" p
      WHERE r."code" = 'member' AND p."code" = 'task.assign'
      ON CONFLICT ON CONSTRAINT "uq_role_permissions_role_permission" DO NOTHING
    `);
  }
}
