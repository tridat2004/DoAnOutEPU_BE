require('reflect-metadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const { of } = require('rxjs');
const { AiAssignmentService } = require('../src/modules/ai-assignment/ai-assignment.service.ts');

// The AI service answers or fails within LLM_TOTAL_TIMEOUT_SECONDS (60s), retries included.
const AI_SERVICE_BUDGET_MS = 60000;

test('one-shot AI calls wait longer than the AI service can spend retrying', async () => {
  const previous = process.env.AI_AGENT_BASE_URL;
  process.env.AI_AGENT_BASE_URL = 'http://agent.test';
  try {
    const timeouts = {};
    const service = Object.create(AiAssignmentService.prototype);
    service.httpService = { post: (url, _body, config) => { timeouts[url.split('/').pop()] = config.timeout; return of({ data: {} }); } };
    const calls = Object.getOwnPropertyNames(AiAssignmentService.prototype).filter((n) => /^callAi.*(Summary|Risk)/.test(n));
    for (const name of calls) await service[name]({});
    assert.deepEqual(Object.keys(timeouts).sort(), ['project-risk-summary', 'project-summary', 'task-risk']);
    for (const [route, ms] of Object.entries(timeouts)) assert.ok(ms > AI_SERVICE_BUDGET_MS, `${route}: ${ms}`);
  } finally {
    if (previous === undefined) delete process.env.AI_AGENT_BASE_URL; else process.env.AI_AGENT_BASE_URL = previous;
  }
});
