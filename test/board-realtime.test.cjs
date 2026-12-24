require('reflect-metadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const { lastValueFrom, of, throwError } = require('rxjs');
const { BoardGateway } = require('../src/modules/realtime/board.gateway.ts');
const { BoardChangeInterceptor } = require('../src/modules/realtime/board-change.interceptor.ts');

const PROJECT = '11111111-1111-4111-8111-111111111111';
const member = (codes, project = { id: PROJECT }) => ({ project, role: { rolePermissions: codes.map((code) => ({ permission: { code } })) } });
const join = async (user, membership, projectId = PROJECT) => {
  const rooms = [];
  const gateway = new BoardGateway({ findByProjectAndUser: async () => membership });
  const result = await gateway.join({ data: { authenticated: Promise.resolve(user) }, join: async (room) => rooms.push(room) }, { projectId });
  return { result, rooms };
};

test('only people who can view the tasks of a project may follow its board', async () => {
  const user = { id: 'u', systemRole: 'USER' };
  assert.deepEqual(await join(user, member(['task.view'])), { result: { joined: true }, rooms: [`board:${PROJECT}`] });
  assert.deepEqual((await join({ id: 'a', systemRole: 'ADMIN' }, null)).rooms, [`board:${PROJECT}`]);
  for (const [who, membership, id] of [
    [user, null, PROJECT],
    [user, member(['project.view']), PROJECT],
    [user, member(['task.view'], null), PROJECT],
    [undefined, member(['task.view']), PROJECT],
    [{ id: 'a', systemRole: 'ADMIN' }, null, 'not-a-uuid'],
  ]) assert.deepEqual(await join(who, membership, id), { result: { joined: false }, rooms: [] });
});

test('a successful change tells the project board, reads and failures do not', async () => {
  const sent = [];
  const gateway = new BoardGateway({});
  gateway.server = { to: (room) => ({ emit: (event, payload) => sent.push([room, event, payload]) }) };
  const interceptor = new BoardChangeInterceptor(gateway);
  const run = (method, handler) => lastValueFrom(interceptor.intercept(
    { switchToHttp: () => ({ getRequest: () => ({ method, params: { projectId: PROJECT } }) }) }, { handle: () => handler }));
  await run('GET', of('x'));
  await assert.rejects(run('PATCH', throwError(() => new Error('conflict'))));
  assert.deepEqual(sent, []);
  assert.equal(await run('PATCH', of('saved')), 'saved');
  assert.deepEqual(sent, [[`board:${PROJECT}`, 'board:changed', { projectId: PROJECT }]]);
});

test('every controller that changes what a board shows broadcasts it', () => {
  const { INTERCEPTORS_METADATA } = require('@nestjs/common/constants');
  const { TasksController } = require('../src/modules/tasks/tasks.controller.ts');
  const { BoardController } = require('../src/modules/board/board.controller.ts');
  const { AiRecommendationController } = require('../src/modules/ai-assignment/ai-recommendation.controller.ts');
  for (const target of [TasksController, BoardController, AiRecommendationController.prototype.assign])
    assert.ok(Reflect.getMetadata(INTERCEPTORS_METADATA, target)?.includes(BoardChangeInterceptor), target.name);
});
