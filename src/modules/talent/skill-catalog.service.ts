import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AppErrors } from '../../common/exceptions/exception';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { MAX_NEW_SKILLS, normalizeCategory, normalizeSkillName } from './skill-catalog.policy';

/** A user can introduce at most this many pending skills per rolling 24 hours. */
export const MAX_PENDING_PER_USER_PER_DAY = 100;

/** `EntityManager.query` returns `any`; this gives each call site a concrete row type. */
const run = <T>(tx: EntityManager, sql: string, args: unknown[] = []): Promise<T[]> =>
  tx.query(sql, args);

export type PendingSkillInput = { name: string; category?: string };
/** `requested` is the name the caller sent, so it can be matched to the skill it resolved to (an alias resolves to the canonical name). */
export type ResolvedSkill = { requested: string; name: string; skillId: string; created: boolean };
export type AdminSkillRow = {
  id: string;
  name: string;
  category: string;
  status: 'approved' | 'pending';
  createdAt: string;
  createdByName: string | null;
  aliases: string[];
  userCount: number;
  taskCount: number;
};

@Injectable()
export class SkillCatalogService {
  constructor(private readonly db: DataSource) {}

  /**
   * Resolves names a user confirmed from a CV import. A name that already exists (as a skill or alias)
   * reuses it, so the same skill is never created twice. Everything else is created as 'pending'
   * until an admin reviews it.
   */
  resolveOrCreatePending(
    actor: AuthenticatedUser,
    items: PendingSkillInput[],
  ): Promise<ResolvedSkill[]> {
    if (items.length > MAX_NEW_SKILLS) throw AppErrors.skillCatalog.tooMany();
    return this.db.transaction(async (tx) => {
      const result: ResolvedSkill[] = [];
      const wanted = new Map<string, { item: PendingSkillInput; name: string }>();
      for (const item of items) {
        const name = normalizeSkillName(item.name);
        if (!name) throw AppErrors.skillCatalog.invalidName();
        const key = name.toLowerCase();
        if (!wanted.has(key)) wanted.set(key, { item, name });
      }
      // Always insert in the same order, so two users adding the same names cannot deadlock.
      const ordered = [...wanted].sort(([a], [b]) => (a < b ? -1 : 1));
      for (const [key, { item, name }] of ordered) {
        const existing = await this.findByName(tx, key);
        if (existing) {
          result.push({
            requested: item.name,
            name: existing.name,
            skillId: existing.id,
            created: false,
          });
          continue;
        }
        await this.assertDailyBudget(tx, actor.id);
        const [skill] = await run<{ id: string; name: string }>(
          tx,
          `INSERT INTO skills(name, category, status, created_by) VALUES ($1, $2, 'pending', $3) ON CONFLICT DO NOTHING RETURNING id, name`,
          [name, normalizeCategory(item.category), actor.id],
        );
        if (!skill) {
          // Another user added the same name after the lookup above; use theirs.
          const winner = await this.findByName(tx, key);
          if (!winner) throw AppErrors.skillCatalog.nameTaken();
          result.push({
            requested: item.name,
            name: winner.name,
            skillId: winner.id,
            created: false,
          });
          continue;
        }
        await tx.query(
          'INSERT INTO skill_aliases(alias, skill_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [key, skill.id],
        );
        result.push({ requested: item.name, name: skill.name, skillId: skill.id, created: true });
      }
      return result;
    });
  }

  async adminList({
    status,
    keyword,
    page,
    limit,
  }: {
    status: 'pending' | 'approved' | 'all';
    keyword?: string;
    page: number;
    limit: number;
  }): Promise<{ items: AdminSkillRow[]; total: number }> {
    const filters: string[] = [];
    const args: unknown[] = [];
    if (status !== 'all') {
      args.push(status);
      filters.push(`s.status = $${args.length}`);
    }
    if (keyword?.trim()) {
      // The keyword is plain text, so escape the LIKE wildcards.
      args.push(
        `%${keyword
          .trim()
          .toLowerCase()
          .replace(/[\\%_]/g, '\\$&')}%`,
      );
      filters.push(`lower(s.name) LIKE $${args.length}`);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const [{ total }] = await run<{ total: number }>(
      this.db.manager,
      `SELECT count(*)::int AS total FROM skills s ${where}`,
      args,
    );
    const items = await run<AdminSkillRow>(
      this.db.manager,
      `SELECT s.id, s.name, s.category, s.status, s.created_at AS "createdAt", u.full_name AS "createdByName",
         COALESCE((SELECT array_agg(a.alias ORDER BY a.alias) FROM skill_aliases a WHERE a.skill_id = s.id), '{}') AS aliases,
         (SELECT count(DISTINCT us.user_id)::int FROM user_skills us WHERE us.catalog_id = s.id) AS "userCount",
         (SELECT count(*)::int FROM task_skills ts WHERE ts.skill_id = s.id) AS "taskCount"
       FROM skills s LEFT JOIN users u ON u.id = s.created_by
       ${where}
       ORDER BY (s.status = 'pending') DESC, s.created_at DESC, s.name, s.id
       LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
      [...args, limit, (page - 1) * limit],
    );
    return { items, total };
  }

  /** Approve and/or rename and/or recategorize. Renaming keeps the old name as an alias so CV matching still works. */
  update(id: string, patch: { name?: string; category?: string; status?: 'approved' | 'pending' }) {
    return this.db.transaction(async (tx) => {
      const [skill] = await run<{ id: string; name: string }>(
        tx,
        'SELECT id, name FROM skills WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!skill) throw AppErrors.skillCatalog.notFound();
      let name: string = skill.name;
      if (patch.name !== undefined) {
        const next = normalizeSkillName(patch.name);
        if (!next) throw AppErrors.skillCatalog.invalidName();
        const clash = await this.findByName(tx, next.toLowerCase());
        if (clash && clash.id !== id) throw AppErrors.skillCatalog.nameTaken();
        name = next;
        await tx.query(
          'INSERT INTO skill_aliases(alias, skill_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [next.toLowerCase(), id],
        );
        await tx.query('UPDATE user_skills SET skill_name = $1 WHERE catalog_id = $2', [next, id]);
      }
      await tx.query(
        `UPDATE skills SET name = $2, category = COALESCE($3, category), status = COALESCE($4, status) WHERE id = $1`,
        [
          id,
          name,
          patch.category !== undefined ? normalizeCategory(patch.category) : null,
          patch.status ?? null,
        ],
      );
      const [row] = await run<{ id: string; name: string; category: string; status: string }>(
        tx,
        'SELECT id, name, category, status FROM skills WHERE id = $1',
        [id],
      );
      return row;
    });
  }

  /** Moves everything that points at `sourceId` onto `targetId`, then removes the source skill. */
  merge(sourceId: string, targetId: string) {
    if (sourceId === targetId) throw AppErrors.skillCatalog.mergeSelf();
    return this.db.transaction(async (tx) => {
      const rows = await run<{ id: string; name: string }>(
        tx,
        'SELECT id, name FROM skills WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
        [[sourceId, targetId]],
      );
      const source = rows.find((r) => r.id === sourceId);
      const target = rows.find((r) => r.id === targetId);
      if (!source || !target) throw AppErrors.skillCatalog.notFound();
      // Where a user (or task) already has the target skill, keep that row and drop the source one.
      await tx.query(
        `DELETE FROM user_skills us WHERE us.catalog_id = $1
           AND EXISTS (SELECT 1 FROM user_skills t WHERE t.user_id = us.user_id AND t.catalog_id = $2)`,
        [sourceId, targetId],
      );
      await tx.query(
        'UPDATE user_skills SET catalog_id = $2, skill_name = $3 WHERE catalog_id = $1',
        [sourceId, targetId, target.name],
      );
      await tx.query(
        `DELETE FROM task_skills ts WHERE ts.skill_id = $1
           AND EXISTS (SELECT 1 FROM task_skills t WHERE t.task_id = ts.task_id AND t.skill_id = $2)`,
        [sourceId, targetId],
      );
      await tx.query('UPDATE task_skills SET skill_id = $2 WHERE skill_id = $1', [
        sourceId,
        targetId,
      ]);
      await tx.query('UPDATE skill_aliases SET skill_id = $2 WHERE skill_id = $1', [
        sourceId,
        targetId,
      ]);
      await tx.query(
        `UPDATE project_invitations i SET proposed_skills = (
             SELECT jsonb_agg(jsonb_set(d.item, '{skillId}', to_jsonb(d.skill_id)) ORDER BY d.ord)
             FROM (
               SELECT DISTINCT ON (m.skill_id) m.* FROM (
                 SELECT e.item, e.ord, e.item->>'skillId' = $1::text AS moved,
                   CASE WHEN e.item->>'skillId' = $1::text THEN $2::text ELSE e.item->>'skillId' END AS skill_id
                 FROM jsonb_array_elements(i.proposed_skills) WITH ORDINALITY AS e(item, ord)
               ) m ORDER BY m.skill_id, m.moved, m.ord
             ) d
           ) WHERE i.proposed_skills @> jsonb_build_array(jsonb_build_object('skillId', $1::text))`,
        [sourceId, targetId],
      );
      await tx.query('DELETE FROM skills WHERE id = $1', [sourceId]);
      return { mergedInto: { id: target.id, name: target.name } };
    });
  }

  /** Only unused skills can be deleted; anything in use (open invitations included) must be merged. */
  async remove(id: string) {
    return this.db.transaction(async (tx) => {
      const [skill] = await run<{ id: string }>(
        tx,
        'SELECT id FROM skills WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!skill) throw AppErrors.skillCatalog.notFound();
      const [usage] = await run<{ n: string }>(
        tx,
        `SELECT (SELECT count(*) FROM user_skills WHERE catalog_id = $1) + (SELECT count(*) FROM task_skills WHERE skill_id = $1)
           + (SELECT count(*) FROM project_invitations
              WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
                AND proposed_skills @> jsonb_build_array(jsonb_build_object('skillId', $1::text))) AS n`,
        [id],
      );
      if (Number(usage.n) > 0) throw AppErrors.skillCatalog.inUse();
      await tx.query('DELETE FROM skills WHERE id = $1', [id]);
      return { id };
    });
  }

  private async findByName(
    tx: EntityManager,
    lowerName: string,
  ): Promise<{ id: string; name: string } | undefined> {
    const [byAlias] = await run<{ id: string; name: string }>(
      tx,
      'SELECT s.id, s.name FROM skills s JOIN skill_aliases a ON a.skill_id = s.id WHERE a.alias = $1 LIMIT 1',
      [lowerName],
    );
    if (byAlias) return byAlias;
    const [byName] = await run<{ id: string; name: string }>(
      tx,
      'SELECT id, name FROM skills WHERE lower(name) = $1 LIMIT 1',
      [lowerName],
    );
    return byName;
  }

  private async assertDailyBudget(tx: EntityManager, userId: string) {
    const [row] = await run<{ n: number }>(
      tx,
      `SELECT count(*)::int AS n FROM skills WHERE created_by = $1 AND created_at > now() - interval '24 hours'`,
      [userId],
    );
    if (row.n >= MAX_PENDING_PER_USER_PER_DAY) throw AppErrors.skillCatalog.dailyLimit();
  }
}
