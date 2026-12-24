require('reflect-metadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const { applyAiRanking, buildAssigneePayload } = require('../src/modules/ai-assignment/assignee-ai');

const person = (userId, extra = {}) => ({
  userId, fullName: `Name ${userId}`, role: 'Member', skills: [{ skillName: 'React', levelScore: 60 }], openTasksCount: 1,
  overdueTasksCount: 0, availabilityHours: 40, finalScore: 0.5, reasonText: 'rule', missingEvidence: [],
  scoreBreakdownJson: { skillMatch: 1, workloadScore: 1, overdueScore: 1 }, ...extra,
});
const people = [person('u1'), person('u2')];
const pick = (id, score, extra = {}) => ({ id, score, reason: 'Because', risk: '', ...extra });

test('AI payload holds facts and handles, never identities', () => {
  const known = { status: 'known', overbookedDays: 2, overloadHours: 6 };
  const payload = buildAssigneePayload(
    { title: 'Fix cart', description: '<p>Total&nbsp;is wrong</p>', priority: 'High', hours: 8, startDate: null, dueDate: null },
    [{ name: 'React', level: 3, skillId: 'secret' }],
    [person('u1', { capacity: known }), person('u2', { capacity: { ...known, status: 'partial' } })],
    new Map([['u2', ['Build cart']]]),
  );
  assert.equal(payload.task.description, 'Total is wrong');
  assert.deepEqual(payload.candidates.map((c) => [c.id, c.overload, c.recentTasks]), [
    ['M1', { days: 2, hours: 6 }, []],
    ['M2', null, ['Build cart']],
  ]);
  assert.doesNotMatch(JSON.stringify(payload), /u1|u2|Name|secret/);
});

test('AI ranking decides order, score and reasons but keeps computed facts', () => {
  const ranked = applyAiRanking({ picks: [pick('M2', 88, { risk: ' Busy ' }), pick('M1', 60)] }, people);
  assert.deepEqual(ranked.map((r) => [r.userId, r.finalScore, r.reasonText, r.risk]), [
    ['u2', 0.88, 'Because', 'Busy'],
    ['u1', 0.6, 'Because', ''],
  ]);
  assert.deepEqual(ranked[0].scoreBreakdownJson, people[1].scoreBreakdownJson);
});

test('an unusable AI ranking is refused', () => {
  for (const raw of [
    null, {}, { picks: [pick('M1', 90)] }, { picks: [pick('M1', 90), pick('M1', 80)] }, { picks: [pick('M1', 90), pick('M7', 80)] },
    { picks: [pick('M1', 50), pick('M2', 80)] }, { picks: [pick('M1', 190), pick('M2', 80)] }, { picks: [pick('M1', NaN), pick('M2', 80)] },
    { picks: [pick('M1', 90, { reason: ' ' }), pick('M2', 80)] }, { picks: [null, pick('M2', 80)] },
  ]) assert.equal(applyAiRanking(raw, people), null, JSON.stringify(raw));
});
