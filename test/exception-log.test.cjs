const { test } = require('node:test');
const assert = require('node:assert/strict');
const { NotFoundException } = require('@nestjs/common');
const { AppErrors } = require('../src/common/exceptions/exception.ts');
const { GlobalExceptionFilter } = require('../src/common/exceptions/exception-handler.ts');

function handle(error) {
  const filter = new GlobalExceptionFilter();
  const logged = [];
  let body;
  filter.logger.error = (...parts) => logged.push(parts.join('\n'));
  const res = { status: () => ({ json: (value) => (body = value) }) };
  const req = { method: 'GET', path: '/tasks', url: '/tasks?token=secret' };
  filter.catch(error, { switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) });
  return { logged, body };
}

test('a 500 logs what really went wrong, and tells the client nothing about it', () => {
  const { logged, body } = handle(AppErrors.task.taskListLoadFailed().causedBy(new Error('relation "tasks" is gone')));
  assert.equal(logged.length, 1);
  assert.match(logged[0], /GET \/tasks/);
  assert.match(logged[0], /relation "tasks" is gone/);
  assert.doesNotMatch(logged[0], /secret/);
  assert.doesNotMatch(JSON.stringify(body), /relation/);
});

test('errors caused by the request are not logged', () => {
  assert.equal(handle(AppErrors.task.taskNotFound()).logged.length, 0);
  assert.equal(handle(new NotFoundException()).logged.length, 0);
});
