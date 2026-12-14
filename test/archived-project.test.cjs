const test = require('node:test');
const assert = require('node:assert/strict');
const { blockedByArchive, archivedPermissions } = require('../src/common/guards/archived-project.ts');

test('writes to an archived project are blocked', () => {
  assert.equal(blockedByArchive('PATCH', ['task.update']), true);
  assert.equal(blockedByArchive('POST', ['task.comment']), true);
  assert.equal(blockedByArchive('DELETE', ['project.manage_members']), true);
  assert.equal(blockedByArchive('patch', ['project.update']), true); // unarchive too
});

test('reads stay allowed, even when they need a write permission', () => {
  assert.equal(blockedByArchive('GET', ['task.delete']), false); // trash list
  assert.equal(blockedByArchive('GET', ['project.manage_members']), false);
  assert.equal(blockedByArchive('POST', ['project.view']), false); // AI summary, leave project
});

test('archived projects keep only view permissions', () => {
  assert.deepEqual(archivedPermissions(['project.view', 'task.assign', 'task.update', 'task.view']), ['project.view', 'task.view']);
});
