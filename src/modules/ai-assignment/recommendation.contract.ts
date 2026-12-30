import { CapacityForecast } from '../capacity/capacity.math';
import { BadGatewayException, ConflictException } from '@nestjs/common';
import { SystemRole } from '../auth/constants/system-role.constant';
import { ProjectMember } from '../projects/entities/project-member.entity';

export interface RankedCandidate {
  capacity?: CapacityForecast;
  userId: string;
  fullName: string;
  finalScore: number;
  reasonText: string;
  scoreBreakdownJson: Record<string, number>;
  missingEvidence: string[];
}
export interface CandidateSnapshot extends RankedCandidate {
  matchedSkillCount?: number;
  availabilityHours?: number;
  overdueTasksCount?: number;
  /** Main concern written by the AI ranking; empty when it sees none. */
  risk?: string;
  role: string;
  skills: { skillName: string; levelScore: number }[];
  openTasksCount: number;
}
export interface Ranking {
  recommendedUserId: string;
  finalScore: number;
  reasonText: string;
  scoreBreakdownJson: Record<string, number>;
  algorithmVersion: string;
  topCandidates: RankedCandidate[];
}
export function isEligible(member: ProjectMember): boolean {
  return (
    !!member.user?.isActive &&
    (member.user.systemRole === SystemRole.ADMIN ||
      !!member.role?.rolePermissions?.some((rp) => rp.permission.code === 'task.update'))
  );
}
const score = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const components = ['skillMatch', 'workloadScore', 'experienceScore', 'continuityScore'];
const breakdown = (v: unknown): v is Record<string, number> =>
  object(v) &&
  Object.keys(v).length === components.length &&
  components.every((key) => score(v[key]));
export function validateRanking(value: unknown, eligibleIds: string[]): Ranking {
  const invalid = () => {
    throw new BadGatewayException('Invalid recommendation service response');
  };
  if (!object(value)) return invalid();
  const rows = value.topCandidates;
  if (
    !Array.isArray(rows) ||
    rows.length !== Math.min(3, eligibleIds.length) ||
    !rows.length ||
    value.algorithmVersion !== 'rules-v2' ||
    !score(value.finalScore) ||
    typeof value.reasonText !== 'string' ||
    !breakdown(value.scoreBreakdownJson)
  )
    return invalid();
  const seen = new Set<string>();
  let previous = Infinity;
  for (const row of rows) {
    if (
      !object(row) ||
      typeof row.userId !== 'string' ||
      !eligibleIds.includes(row.userId) ||
      seen.has(row.userId) ||
      !score(row.finalScore) ||
      row.finalScore > previous ||
      typeof row.reasonText !== 'string' ||
      !breakdown(row.scoreBreakdownJson) ||
      !Array.isArray(row.missingEvidence) ||
      !row.missingEvidence.every((v) => typeof v === 'string')
    )
      return invalid();
    seen.add(row.userId);
    previous = row.finalScore;
  }
  const best = rows[0] as RankedCandidate;
  if (
    value.recommendedUserId !== best.userId ||
    value.finalScore !== best.finalScore ||
    value.reasonText !== best.reasonText
  )
    return invalid();
  const winnerBreakdown = best.scoreBreakdownJson;
  const rootBreakdown = value.scoreBreakdownJson;
  if (components.some((key) => rootBreakdown[key] !== winnerBreakdown[key])) return invalid();
  return value as unknown as Ranking;
}
export function checkAssignmentVersion(
  log: {
    taskUpdatedAt: Date | null;
    appliedUserId: string | null;
    appliedTaskUpdatedAt: Date | null;
  },
  current: Date,
  expected: string,
  userId: string,
  currentAssignee: string | null,
): boolean {
  if (!log.taskUpdatedAt || log.taskUpdatedAt.toISOString() !== expected)
    throw new ConflictException('Recommendation is stale. Recalculate suggestions.');
  if (
    log.appliedUserId === userId &&
    currentAssignee === userId &&
    log.appliedTaskUpdatedAt?.getTime() === current.getTime()
  )
    return true;
  if (log.appliedUserId || log.taskUpdatedAt.getTime() !== current.getTime())
    throw new ConflictException('Task changed. Recalculate suggestions.');
  return false;
}
