import 'reflect-metadata';
import * as bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import dataSource from '../datasource';
import { User } from '../../modules/users/entities/user.entity';
import { Project } from '../../modules/projects/entities/project.entity';
import { ProjectMember } from '../../modules/projects/entities/project-member.entity';
import { Role } from '../../modules/auth/entities/role.entity';
import { Board } from '../../modules/board/entities/board.entity';
import { BoardColumn } from '../../modules/board/entities/board-column.entity';
import { Task } from '../../modules/tasks/entities/task.entity';
import { TaskStatus } from '../../modules/tasks/entities/task-status.entity';
import { TaskType } from '../../modules/tasks/entities/task-type.entity';
import { Priority } from '../../modules/tasks/entities/priority.entity';
import { TaskComment } from '../../modules/tasks/entities/task-comment.entity';
import { SystemRole } from '../../modules/auth/constants/system-role.constant';
import { ProjectStatus } from '../../modules/projects/constants/project-status.constant';
import { contentVersion } from '../../modules/ai-assignment/task-skills.service';
import { todayInVietnam } from '../../modules/capacity/capacity.math';

const people: [string, string, string[], number, number][] = [
  [
    'an',
    'Nguyen Minh An',
    ['NestJS', 'Node.js', 'Authentication', 'API design', 'PostgreSQL'],
    5,
    40,
  ],
  [
    'binh',
    'Tran Quoc Binh',
    ['NestJS', 'Node.js', 'Authentication', 'API design', 'PostgreSQL'],
    4,
    40,
  ],
  ['chi', 'Le Mai Chi', ['React', 'TypeScript', 'HTML', 'CSS', 'UI design'], 4, 40],
  ['dung', 'Pham Anh Dung', ['React', 'TypeScript', 'JavaScript', 'Testing'], 3, 32],
  ['ha', 'Nguyen Thu Ha', ['Testing', 'SQL', 'Authentication'], 4, 40],
  ['huy', 'Tran Gia Huy', ['Docker', 'Python', 'PostgreSQL', 'SQL'], 4, 40],
  ['lan', 'Do Ngoc Lan', ['Python', 'SQL', 'Database design', 'PostgreSQL'], 5, 40],
  ['minh', 'Bui Quang Minh', ['Python', 'FastAPI', 'SQL', 'API design'], 3, 24],
  ['ngoc', 'Phan Bao Ngoc', ['Figma', 'UI design', 'CSS'], 4, 32],
  ['phuc', 'Hoang Duc Phuc', ['Testing', 'JavaScript', 'SQL'], 3, 40],
  ['trang', 'Vu Huyen Trang', ['React', 'TypeScript', 'UI design'], 2, 24],
  ['khoa', 'Dang Tuan Khoa', ['Java', 'SQL', 'Database design', 'Authentication'], 4, 40],
];
type Work = [string, string[], string | null, string, number, 'low' | 'medium' | 'high' | 'urgent'];
const projects: { key: string; name: string; description: string; tasks: Work[] }[] = [
  {
    key: 'SHOP',
    name: 'Commerce Platform',
    description: 'Online store with product discovery, secure checkout and order tracking.',
    tasks: [
      ['Implement customer sign-in', ['Authentication', 'NestJS'], 'an', 'in_progress', 35, 'high'],
      ['Build product catalog UI', ['React', 'TypeScript'], 'chi', 'in_progress', 20, 'medium'],
      ['Design checkout flow', ['Figma', 'UI design'], 'ngoc', 'done', 0, 'high'],
      ['Create order management API', ['NestJS', 'API design'], 'binh', 'todo', 8, 'high'],
      ['Test checkout regression', ['Testing'], 'ha', 'todo', 12, 'medium'],
      ['Set up preview deployments', ['Docker'], 'huy', 'done', 0, 'low'],
      ['Add product search', ['React', 'TypeScript'], null, 'todo', 12, 'medium'],
      ['Fix cart quantity validation', ['React', 'Testing'], 'dung', 'in_progress', 8, 'urgent'],
      [
        'Review payment failure handling',
        ['Testing', 'Authentication'],
        'ha',
        'review',
        6,
        'urgent',
      ],
      ['Document refund workflow', ['API design'], 'binh', 'done', 0, 'low'],
    ],
  },
  {
    key: 'CRM',
    name: 'Customer Support CRM',
    description:
      'Shared customer records, support ticket queues and permission-controlled staff workflows.',
    tasks: [
      [
        'Implement staff access control',
        ['Authentication', 'NestJS'],
        'an',
        'in_progress',
        35,
        'urgent',
      ],
      ['Create ticket queue UI', ['React', 'TypeScript'], 'dung', 'in_progress', 16, 'high'],
      ['Define customer data model', ['Database design', 'SQL'], 'khoa', 'done', 0, 'high'],
      ['Implement customer lookup API', ['Java', 'SQL'], 'khoa', 'todo', 16, 'medium'],
      ['Test ticket assignment rules', ['Testing'], 'phuc', 'todo', 10, 'medium'],
      ['Deploy support staging environment', ['Docker'], 'huy', 'todo', 8, 'medium'],
      ['Add customer history panel', ['React'], null, 'todo', 8, 'low'],
      ['Design ticket priority labels', ['Figma', 'UI design'], 'ngoc', 'review', 6, 'low'],
      ['Resolve overdue ticket export', ['SQL'], 'khoa', 'in_progress', 6, 'urgent'],
      ['Write support acceptance checklist', ['Testing'], 'phuc', 'done', 0, 'medium'],
    ],
  },
  {
    key: 'DATA',
    name: 'Operations Analytics',
    description:
      'Daily operational reporting with validated data pipelines and a dashboard for team leads.',
    tasks: [
      ['Build daily ingestion job', ['Python', 'SQL'], 'lan', 'in_progress', 24, 'high'],
      ['Create reporting API', ['FastAPI', 'API design'], 'minh', 'in_progress', 12, 'high'],
      ['Model reporting warehouse', ['Database design', 'PostgreSQL'], 'lan', 'done', 0, 'high'],
      ['Build metrics dashboard', ['React', 'TypeScript'], 'trang', 'todo', 12, 'medium'],
      ['Validate report totals', ['Testing', 'SQL'], 'phuc', 'todo', 8, 'medium'],
      ['Configure pipeline container', ['Docker', 'Python'], 'huy', 'todo', 8, 'low'],
      ['Add report download endpoint', ['Python', 'API design'], null, 'todo', 12, 'low'],
      ['Review dashboard accessibility', ['UI design'], 'ngoc', 'review', 4, 'medium'],
      ['Resolve delayed report delivery', ['FastAPI'], 'minh', 'in_progress', 4, 'urgent'],
      ['Document reporting definitions', ['SQL'], 'lan', 'done', 0, 'low'],
    ],
  },
  {
    key: 'PORTAL',
    name: 'Employee Service Portal',
    description:
      'New project ready for staffing: employee requests, secure login and self-service reporting.',
    tasks: [
      ['Implement portal authentication', ['Authentication', 'NestJS'], null, 'todo', 16, 'urgent'],
      ['Build request submission form', ['React', 'TypeScript'], null, 'todo', 12, 'high'],
      ['Design service catalog', ['Figma', 'UI design'], null, 'todo', 8, 'medium'],
      ['Create request tracking API', ['NestJS', 'API design'], null, 'todo', 16, 'high'],
      ['Test request approval flow', ['Testing'], null, 'todo', 12, 'medium'],
      ['Prepare deployment configuration', ['Docker'], null, 'todo', 8, 'low'],
      ['Define request data model', ['PostgreSQL', 'Database design'], null, 'todo', 8, 'high'],
      ['Build manager request inbox', ['React', 'TypeScript'], null, 'todo', 16, 'medium'],
      ['Add request export', ['Python', 'SQL'], null, 'todo', 8, 'low'],
      ['Prepare acceptance checklist', ['Testing'], null, 'todo', 6, 'low'],
    ],
  },
];
export async function seedScenario(db: DataSource) {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true')
    throw new Error('Refusing to seed demo data in production without ALLOW_DEMO_SEED=true');
  const today = todayInVietnam(),
    at = Date.parse(today),
    dow = new Date(at).getUTCDay();
  const monday = at + ((8 - dow) % 7 || 7) * 86400000;
  const date = (days: number) => new Date(monday + days * 86400000).toISOString().slice(0, 10);
  const hash = await bcrypt.hash(process.env.SEED_DEFAULT_PASSWORD ?? 'Seed123!', 10);
  await db.transaction(async (tx) => {
    if (await tx.findOneBy(Project, { projectKey: 'PORTAL' }))
      throw new Error('Scenario already exists; refusing to overwrite edited demo data.');
    const owner = await tx.findOneByOrFail(User, { username: 'project.admin' }),
      manager = await tx.findOneByOrFail(User, { username: 'manager' });
    const viewer = await tx.findOneByOrFail(User, { username: 'viewer' });
    const roles = new Map((await tx.find(Role)).map((r) => [r.code, r]));
    const users = new Map<string, User>();
    const skillRows: { id: string; name: string }[] = await tx.query('SELECT id,name FROM skills');
    const catalog = new Map<string, string>(skillRows.map((s) => [s.name, s.id]));
    for (const [key, fullName, skills, level, hours] of people) {
      if (await tx.findOneBy(User, { username: 'demo.' + key }))
        throw new Error('Demo account already exists: ' + key);
      const user = await tx.save(
        User,
        tx.create(User, {
          email: key + '@demo.example.com',
          username: 'demo.' + key,
          fullName,
          passwordHash: hash,
          isActive: true,
          systemRole: SystemRole.USER,
        }),
      );
      users.set(key, user);
      await tx.query(
        'INSERT INTO user_profiles(user_id,bio,availability_hours,version) VALUES($1,$2,$3,1)',
        [user.id, 'Demo profile: experienced in ' + skills.join(', ') + '.', hours],
      );
      for (const name of skills) {
        if (!catalog.has(name)) throw new Error('Missing catalog skill ' + name);
        await tx.query(
          'INSERT INTO user_skills(user_id,skill_name,level_score,catalog_id,source) VALUES($1,$2,$3,$4,$5)',
          [user.id, name, level * 20, catalog.get(name), 'self'],
        );
      }
    }
    const statuses = new Map((await tx.find(TaskStatus)).map((s) => [s.code, s]));
    if (!statuses.has('review'))
      statuses.set(
        'review',
        await tx.save(
          TaskStatus,
          tx.create(TaskStatus, { code: 'review', name: 'Review', color: '#F59E0B', position: 2 }),
        ),
      );
    const type = await tx.findOneByOrFail(TaskType, { code: 'task' }),
      priorities = new Map((await tx.find(Priority)).map((p) => [p.code, p]));
    for (const spec of projects) {
      let project = await tx.findOneBy(Project, { projectKey: spec.key });
      project = await tx.save(
        Project,
        tx.create(Project, {
          ...project,
          name: spec.name,
          projectKey: spec.key,
          description: spec.description,
          owner,
          startDate: date(-7),
          endDate: date(18),
          status: spec.key === 'PORTAL' ? ProjectStatus.PLANNING : ProjectStatus.ACTIVE,
        }),
      );
      for (const [user, code] of [
        [owner, 'admin'],
        [manager, 'manager'],
        [viewer, 'viewer'],
      ] as const) {
        if (
          !(await tx.findOneBy(ProjectMember, {
            project: { id: project.id },
            user: { id: user.id },
          }))
        )
          await tx.save(
            ProjectMember,
            tx.create(ProjectMember, {
              project,
              user,
              role: roles.get(code),
              joinedAt: new Date(),
            }),
          );
      }
      for (const key of new Set(spec.tasks.map((t) => t[2]).filter((k): k is string => !!k))) {
        await tx.save(
          ProjectMember,
          tx.create(ProjectMember, {
            project,
            user: users.get(key),
            role: roles.get('member'),
            joinedAt: new Date(),
          }),
        );
      }
      let board = await tx.findOneBy(Board, { project: { id: project.id }, isDefault: true });
      board ??= await tx.save(
        Board,
        tx.create(Board, { project, name: 'Delivery Board', isDefault: true, position: 0 }),
      );
      const columns = new Map<string, BoardColumn>();
      for (const [position, code] of ['todo', 'in_progress', 'review', 'done'].entries()) {
        let column = await tx.findOneBy(BoardColumn, {
          board: { id: board.id },
          status: { id: statuses.get(code)!.id },
        });
        column = await tx.save(
          BoardColumn,
          tx.create(BoardColumn, {
            ...column,
            board,
            status: statuses.get(code),
            name: statuses.get(code)!.name,
            color: statuses.get(code)!.color,
            position,
          }),
        );
        columns.set(code, column);
      }
      for (const [
        i,
        [title, skills, person, status, remaining, priorityCode],
      ] of spec.tasks.entries()) {
        const overdue = i === 8 && spec.key !== 'SHOP' && spec.key !== 'PORTAL',
          done = status === 'done';
        const description = `Deliver ${title.toLowerCase()} for ${spec.name}. Acceptance: the main flow works, invalid inputs are handled, and the result is reviewed with the project manager.`;
        const priority = priorities.get(priorityCode);
        if (!priority) throw new Error('Missing priority ' + priorityCode);
        const task = await tx.save(
          Task,
          tx.create(Task, {
            project,
            taskCode: spec.key + '-' + (i + 1),
            title,
            description,
            taskType: type,
            status: statuses.get(status),
            boardColumn: columns.get(status),
            priority,
            reporter: manager,
            assignee: person ? users.get(person) : null,
            startDate: date(done ? -14 : overdue ? -10 : 0),
            dueDate: date(done ? -10 : overdue ? -7 : 4),
            estimatedHours: done ? 8 : remaining,
            remainingHours: remaining,
            position: i,
          }),
        );
        for (const name of skills)
          await tx.query(
            'INSERT INTO task_skills(task_id,skill_id,required_level) VALUES($1,$2,3)',
            [task.id, catalog.get(name)],
          );
        await tx.query(
          'INSERT INTO task_skill_state(task_id,content_hash,revision,confirmed_by) VALUES($1,$2,1,$3)',
          [task.id, contentVersion(task), manager.id],
        );
        if (i === 0)
          await tx.save(
            TaskComment,
            tx.create(TaskComment, {
              task,
              author: manager,
              content:
                'Demo delivery note: confirm the acceptance criteria before starting. Check capacity across projects before assigning extra work.',
            }),
          );
      }
    }
  });
  return {
    projects: 4,
    employees: people.length,
    tasks: 40,
    workWeek: { start: date(0), end: date(4) },
  };
}
if (require.main === module)
  (async () => {
    try {
      await dataSource.initialize();
      console.log(await seedScenario(dataSource));
    } finally {
      if (dataSource.isInitialized) await dataSource.destroy();
    }
  })().catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  });
