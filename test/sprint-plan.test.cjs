const test = require('node:test');
const assert = require('node:assert/strict');
const { planningWindow, validateAgentPlan } = require('../src/modules/ai-assignment/sprint-plan.service');
const { dailyLoad } = require('../src/modules/capacity/capacity.math');

test('planning window starts today, ends at latest due date, capped at 90 days', () => {
  assert.deepEqual(planningWindow([{ startDate: '2026-12-01', dueDate: '2026-12-20' }], '2026-12-14'), { start: '2026-12-14', end: '2026-12-20' });
  assert.deepEqual(planningWindow([{ startDate: null, dueDate: null }], '2026-12-14'), { start: '2026-12-14', end: '2026-12-27' });
  assert.equal(planningWindow([{ startDate: '2026-12-14', dueDate: '2027-12-14' }], '2026-12-14').end, '2027-03-14');
});

test('agent plan must reference exactly the sent tasks and members', () => {
  const ok = { assignments: [{ taskId: 't1', userId: 'u1' }, { taskId: 't2', userId: null }] };
  assert.ok(validateAgentPlan(ok, ['t1', 't2'], ['u1']));
  assert.equal(validateAgentPlan({ assignments: [{ taskId: 't1', userId: 'intruder' }, { taskId: 't2', userId: null }] }, ['t1', 't2'], ['u1']), null);
  assert.equal(validateAgentPlan({ assignments: [{ taskId: 't1', userId: 'u1' }, { taskId: 't1', userId: 'u1' }] }, ['t1', 't2'], ['u1']), null);
  assert.equal(validateAgentPlan({ assignments: [{ taskId: 't1', userId: 'u1' }] }, ['t1', 't2'], ['u1']), null);
  assert.equal(validateAgentPlan(null, ['t1'], ['u1']), null);
});

test('daily load spreads remaining hours over working days in the window', () => {
  const load = dailyLoad([{ startDate: '2026-12-14', dueDate: '2026-12-18', remainingHours: 10 }], '2026-12-14', '2026-12-20', '2026-12-14');
  assert.deepEqual(load, { '2026-12-14': 2, '2026-12-15': 2, '2026-12-16': 2, '2026-12-17': 2, '2026-12-18': 2 });
});
