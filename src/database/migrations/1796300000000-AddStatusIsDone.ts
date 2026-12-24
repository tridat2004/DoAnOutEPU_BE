import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Finished work used to be recognised by the code 'done', which a column lost as soon as it was
 * renamed or recoloured. The flag stays with the status whatever the column is called.
 */
export class AddStatusIsDone1796300000000 implements MigrationInterface {
  name = 'AddStatusIsDone1796300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "task_statuses" ADD COLUMN "is_done" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `UPDATE "task_statuses" SET "is_done" = true
       WHERE "code" = 'done' OR lower(btrim("name")) IN ('done', 'completed', 'complete', 'closed', 'finished', 'xong', 'hoàn thành', 'hoan thanh')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "task_statuses" DROP COLUMN "is_done"`);
  }
}
