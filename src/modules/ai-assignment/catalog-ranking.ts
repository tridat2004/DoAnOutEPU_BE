import { EntityManager } from 'typeorm';
import { CandidateSnapshot } from './recommendation.contract';

/** All counts and matches come from the same database snapshot. No external model calls. */
export async function rankCatalogCandidates(
  tx: EntityManager,
  projectId: string,
  taskId: string,
): Promise<CandidateSnapshot[]> {
  const rows: {
    id: string;
    full_name: string;
    role: string;
    skills: { skillName: string; levelScore: number }[];
    open: number;
    overdue: number;
    matched: number;
    required: number;
    hours: number;
    final_score: string;
    skill_score: string;
    workload_score: string;
    overdue_score: string;
  }[] = await tx.query(
    `
    WITH eligible AS (
      SELECT u.id, u.full_name, r.name AS role, COALESCE(up.availability_hours,40) AS hours
      FROM project_members pm JOIN users u ON u.id=pm.user_id JOIN roles r ON r.id=pm.role_id
      LEFT JOIN user_profiles up ON up.user_id=u.id
      WHERE pm.project_id=$1 AND u.is_active=true AND (u.system_role='ADMIN' OR EXISTS (
        SELECT 1 FROM role_permissions rp JOIN permissions perm ON perm.id=rp.permission_id
        WHERE rp.role_id=pm.role_id AND perm.code='task.update'
      ))
    ), requirements AS (SELECT * FROM task_skills WHERE task_id=$2),
    levels AS (
      SELECT us.user_id,us.catalog_id,MAX(us.level_score) AS score FROM user_skills us
      JOIN eligible e ON e.id=us.user_id GROUP BY us.user_id,us.catalog_id
    ), matched AS (
      SELECT e.id,COUNT(r.skill_id)::int AS required,
        COUNT(r.skill_id) FILTER (WHERE l.score>0)::int AS matched,
        COALESCE(AVG(LEAST(1.0,COALESCE(l.score,0)::numeric/(r.required_level*20))),0) AS skill_score
      FROM eligible e LEFT JOIN requirements r ON true
      LEFT JOIN levels l ON l.user_id=e.id AND l.catalog_id=r.skill_id GROUP BY e.id
    ), work AS (
      SELECT t.assignee_user_id AS id,COUNT(*)::int AS open,
        COUNT(*) FILTER (WHERE t.due_date<(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)::int AS overdue
      FROM tasks t JOIN projects p ON p.id=t.project_id JOIN task_statuses s ON s.id=t.status_id
      WHERE t.assignee_user_id IN (SELECT id FROM eligible) AND t.id<>$2 AND t.deleted_at IS NULL
        AND p.deleted_at IS NULL AND p.archived_at IS NULL AND NOT s.is_done GROUP BY t.assignee_user_id
    ), components AS (
      SELECT e.*,m.required,m.matched,m.skill_score,COALESCE(w.open,0) AS open,COALESCE(w.overdue,0) AS overdue,
        CASE WHEN e.hours=0 THEN 0 ELSE GREATEST(0,1-COALESCE(w.open,0)::numeric/GREATEST(e.hours::numeric/4,1)) END AS workload_score,
        GREATEST(0,1-COALESCE(w.overdue,0)::numeric/5) AS overdue_score
      FROM eligible e JOIN matched m ON m.id=e.id LEFT JOIN work w ON w.id=e.id
    )
    SELECT c.*,ROUND(CASE WHEN c.skill_score>0 AND c.hours>0
      THEN .70*c.skill_score+.20*c.workload_score+.10*c.overdue_score ELSE 0 END,4) AS final_score,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('skillName',s.name,'levelScore',l.score) ORDER BY s.name)
        FROM levels l JOIN skills s ON s.id=l.catalog_id WHERE l.user_id=c.id),'[]'::jsonb) AS skills
    FROM components c ORDER BY final_score DESC,c.skill_score DESC,c.id
  `,
    [projectId, taskId],
  );
  return rows.map((r) => ({
    userId: r.id,
    fullName: r.full_name,
    role: r.role,
    skills: r.skills,
    openTasksCount: r.open,
    overdueTasksCount: r.overdue,
    matchedSkillCount: r.matched,
    requiredSkillCount: r.required,
    availabilityHours: r.hours,
    finalScore: Number(r.final_score),
    scoreBreakdownJson: {
      skillMatch: round(r.skill_score),
      workloadScore: round(r.workload_score),
      overdueScore: round(r.overdue_score),
    },
    missingEvidence: [
      ...(r.matched === 0 ? ['matchingSkills'] : []),
      ...(r.hours === 0 ? ['availability'] : []),
    ],
    reasonText:
      r.matched === 0
        ? `No matching skill evidence recorded for ${r.required} required skills. This does not mean the person lacks the ability. ${r.open} open tasks; ${r.overdue} overdue.`
        : `Matches ${r.matched}/${r.required} required skills; proficiency fit ${Math.round(Number(r.skill_score) * 100)}%. ${r.open} other open tasks; ${r.overdue} overdue; ${r.hours} available hours/week. Workload uses task counts as an estimate.`,
  }));
}
const round = (value: unknown) => Math.round(Number(value) * 10000) / 10000;
