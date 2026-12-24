require('reflect-metadata');
require('dotenv/config');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const { DataSource } = require('typeorm');
const { createDatabaseOptions } = require('../src/database/database.config');
const { DashboardService } = require('../src/modules/dashboard/dashboard.service');
const { Project } = require('../src/modules/projects/entities/project.entity');
const { ProjectMember } = require('../src/modules/projects/entities/project-member.entity');
const { User } = require('../src/modules/users/entities/user.entity');
const { Board } = require('../src/modules/board/entities/board.entity');
const { BoardColumn } = require('../src/modules/board/entities/board-column.entity');
const { Task } = require('../src/modules/tasks/entities/task.entity');
const { TaskStatus } = require('../src/modules/tasks/entities/task-status.entity');
const { TaskType } = require('../src/modules/tasks/entities/task-type.entity');
const { Priority } = require('../src/modules/tasks/entities/priority.entity');
const { TaskHistory } = require('../src/modules/tasks/entities/task-history.entity');
const { AiAssignmentLog } = require('../src/modules/ai-assignment/entities/ai-assignment-log.entity');

test('dashboard statuses on disposable PostgreSQL', { skip: !process.env.RUN_TALENT_INTEGRATION }, async (t) => {
  const options = createDatabaseOptions();
  const database = 'codex_dashboard_test_' + randomUUID().replaceAll('-', '');
  const admin = new Client({ host: options.host, port: options.port, user: options.username, password: options.password, database: options.database });
  await admin.connect();
  let db;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${database}"`);
    created = true;
    db = new DataSource({ ...options, database, synchronize: true, migrations: [] });
    await db.initialize();
    const repo = (entity) => db.getRepository(entity);
    const service = new DashboardService(...[Project, Task, Priority, ProjectMember, TaskHistory, AiAssignmentLog].map(repo));

    const user = await repo(User).save({ email: 'a@example.test', username: 'a', fullName: 'A', passwordHash: 'unused' });
    const priority = await repo(Priority).save({ code: 'medium', name: 'Medium', weight: 2 });
    const taskType = await repo(TaskType).save({ code: 'task', name: 'Task' });
    // Review and Done share a position, like the seeded data; the board decides the real order.
    const status = {};
    for (const [code, name, position] of [['todo', 'To Do', 0], ['done', 'Done', 2], ['review', 'Review', 2], ['column_x', 'To Do', 0], ['column_y', 'Blocked', 1]])
      status[code] = await repo(TaskStatus).save({ code, name, position, color: '#000000', isDone: code === 'done' });
    const project = async (key) => repo(Project).save({ name: key, projectKey: key, owner: user });
    const board = async (owner, name, isDefault, codes) => {
      const saved = await repo(Board).save({ project: owner, name, isDefault, position: isDefault ? 0 : 1 });
      for (const [position, code] of codes.entries())
        await repo(BoardColumn).save({ board: saved, status: status[code], name: code === 'review' ? 'QA check' : status[code].name, color: code === 'review' ? '#123456' : null, position });
    };
    const a = await project('AAA');
    const b = await project('BBB');
    await board(a, 'Main', true, ['todo', 'review', 'done']);
    await board(a, 'Second', false, ['column_x', 'column_y']);
    await board(b, 'Main', true, ['column_x']);
    const addTask = (code, title) => repo(Task).save({ project: a, taskCode: title, title, status: status[code], priority, taskType, reporter: user });
    await addTask('todo', 'AAA-1');
    await addTask('todo', 'AAA-2');
    await addTask('column_y', 'AAA-3');
    await repo(Task).softRemove(await addTask('done', 'AAA-4'));

    const summary = async (id) => (await service.getProjectDashboard(id, user)).data.taskSummary;

    await t.test('lists the default board columns in board order, plus other statuses that hold tasks', async () => {
      const result = await summary(a.id);
      assert.deepEqual(result.byStatus.map((s) => [s.code, s.name, s.count]), [
        ['todo', 'To Do', 2], ['review', 'QA check', 0], ['done', 'Done', 0], ['column_y', 'Blocked', 1],
      ]);
      assert.equal(result.totalTasks, 3);
      // A column's own colour wins; without one the status colour is used.
      assert.deepEqual(result.byStatus.map((s) => s.color), ['#000000', '#123456', '#000000', '#000000']);
    });

    await t.test('does not show statuses of other projects', async () => {
      assert.deepEqual((await summary(b.id)).byStatus.map((s) => [s.code, s.count]), [['column_x', 0]]);
    });
  } finally {
    if (db?.isInitialized) await db.destroy();
    if (created) await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await admin.end();
  }
});
