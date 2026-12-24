/** Rules for skills that enter the shared catalog from CV imports (pure functions, easy to test). */

export const SKILL_CATEGORIES = [
  'Backend',
  'Frontend',
  'Mobile',
  'Data',
  'AI',
  'DevOps',
  'QA',
  'Design',
  'Other',
] as const;
export type SkillCategory = (typeof SKILL_CATEGORIES)[number];

/** A skill name: letters (any language), digits and the punctuation real skills use (C#, C++, .NET, CI/CD, Node.js). */
const NAME_PATTERN = /^(?=.*[\p{L}\p{N}])[\p{L}\p{N}.][\p{L}\p{N} .+#/&()'_-]*$/u;
const MIN_NAME = 2;
const MAX_NAME = 60;

/** Soft skills and generic words are not catalog skills: they cannot be assessed against a task. */
const NOT_A_SKILL = new Set([
  'teamwork',
  'team work',
  'communication',
  'leadership',
  'problem solving',
  'problem-solving',
  'time management',
  'english',
  'vietnamese',
  'japanese',
  'korean',
  'chinese',
  'critical thinking',
  'creativity',
  'adaptability',
  'responsibility',
  'work ethic',
  'self-learning',
  'self learning',
  'presentation',
  'negotiation',
  'collaboration',
  'attention to detail',
  'fast learner',
  'team player',
  'microsoft office',
  'ms office',
]);

export function normalizeSkillName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (name.length < MIN_NAME || name.length > MAX_NAME || !NAME_PATTERN.test(name)) return null;
  if (NOT_A_SKILL.has(name.toLowerCase())) return null;
  return name;
}

export function normalizeCategory(raw: unknown): SkillCategory {
  const wanted = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const found = SKILL_CATEGORIES.find((c) => c.toLowerCase() === wanted);
  return found ?? 'Other';
}

/** Most new skills one CV import returns, and most a user can confirm in one request. */
export const MAX_NEW_SKILLS = 40;
