import { CandidateSnapshot } from './recommendation.contract';

export const AI_RANKING_VERSION = 'ai-v1';
export const RULE_RANKING_VERSION = 'catalog-v2';
/** Most people sent to the model for one task. */
export const MAX_AI_CANDIDATES = 20;
const MAX_PICKS = 3;
const MAX_TEXT = 400;

type AiTask = {
  title: string;
  description: string | null;
  priority: string | null;
  hours: number | null;
  startDate: string | null;
  dueDate: string | null;
};
type RequiredSkill = { name: string; level: number };

const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const handle = (index: number) => `M${index + 1}`;

/** Candidates are identified only by position (M1, M2...): names, emails and user IDs stay in this service. */
export function buildAssigneePayload(
  task: AiTask,
  requiredSkills: RequiredSkill[],
  candidates: CandidateSnapshot[],
  recentTasks: Map<string, string[]>,
) {
  return {
    task: {
      ...task,
      description: plainText(task.description ?? '').slice(0, 4000),
      requiredSkills: requiredSkills.map(({ name, level }) => ({ name, level })),
    },
    candidates: candidates.map((c, index) => ({
      id: handle(index),
      weeklyHours: c.availabilityHours ?? 0,
      skills: c.skills.slice(0, 100).map((s) => ({
        name: s.skillName,
        level: Math.max(1, Math.min(5, Math.round(s.levelScore / 20))),
      })),
      skillFit: Number(c.scoreBreakdownJson.skillMatch),
      openTasks: c.openTasksCount,
      overdueTasks: c.overdueTasksCount ?? 0,
      overload:
        c.capacity?.status === 'known'
          ? { days: c.capacity.overbookedDays, hours: c.capacity.overloadHours }
          : null,
      recentTasks: recentTasks.get(c.userId) ?? [],
    })),
  };
}

/** Puts the model's order, score and reasons on the candidates sent. Returns null if the answer is unusable. */
export function applyAiRanking(
  raw: unknown,
  candidates: CandidateSnapshot[],
): CandidateSnapshot[] | null {
  const picks = (raw as { picks?: unknown } | null)?.picks;
  if (!Array.isArray(picks) || picks.length !== Math.min(MAX_PICKS, candidates.length)) return null;
  const byHandle = new Map(candidates.map((c, index) => [handle(index), c]));
  const result: CandidateSnapshot[] = [];
  let previous = 100;
  for (const pick of picks as Record<string, unknown>[]) {
    const { id, score, reason, risk } = pick ?? {};
    const candidate = typeof id === 'string' ? byHandle.get(id) : undefined;
    if (!candidate || typeof score !== 'number' || !(score >= 0 && score <= previous)) return null;
    if (typeof reason !== 'string' || !reason.trim() || typeof risk !== 'string') return null;
    byHandle.delete(id as string); // a second pick of the same person is rejected
    previous = score;
    result.push({
      ...candidate,
      finalScore: Math.round(score) / 100,
      reasonText: reason.trim().slice(0, MAX_TEXT),
      risk: risk.trim().slice(0, MAX_TEXT),
    });
  }
  return result;
}
