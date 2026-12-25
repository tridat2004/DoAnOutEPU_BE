import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RedisService } from '../../shared/redis/redis.service';
import { todayInVietnam } from '../capacity/capacity.math';
import { NotificationsService } from '../notifications/notifications.service';

const CHECK_EVERY_MS = 60 * 60 * 1000;
const DAY_MS = 86400000;
/** Older overdue tasks are left alone, so nobody gets a pile of messages about abandoned work. */
const OVERDUE_DAYS = 7;
// Longer than a task stays in that window, so it is never announced twice.
const REMEMBER_SECONDS = 14 * 24 * 60 * 60;

type DueTask = { id: string; code: string; projectId: string; userId: string; dueDate: string };

/** Tells each assignee about an unfinished task: once when it is due today or tomorrow, once when it is overdue. */
@Injectable()
export class DueRemindersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DueRemindersService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: DataSource,
    private readonly redis: RedisService,
    private readonly notifications: NotificationsService,
  ) {}

  // Checked at startup and then hourly, so a server that was off at a fixed time still sends them.
  onApplicationBootstrap() {
    const check = () =>
      void this.remind().catch((error) =>
        this.logger.error(`Due date reminders failed: ${String(error)}`),
      );
    check();
    this.timer = setInterval(check, CHECK_EVERY_MS);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async remind(today = todayInVietnam()) {
    const day = (offset: number) =>
      new Date(Date.parse(today) + offset * DAY_MS).toISOString().slice(0, 10);
    const tasks: DueTask[] = await this.db.query(
      `SELECT t.id, t.task_code AS code, t.project_id AS "projectId", u.id AS "userId", t.due_date::text AS "dueDate"
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       JOIN task_statuses s ON s.id = t.status_id
       JOIN users u ON u.id = t.assignee_user_id
       WHERE t.due_date BETWEEN $1::date AND $2::date AND NOT s.is_done AND u.is_active
         AND t.deleted_at IS NULL AND p.deleted_at IS NULL AND p.archived_at IS NULL
         AND EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = u.id)
       ORDER BY t.due_date, t.task_code`,
      [day(-OVERDUE_DAYS), day(1)],
    );
    let sent = 0;
    for (const task of tasks) {
      // A new assignee or a new due date makes a new key, so it is reminded again.
      const isOverdue = task.dueDate < today;
      const key = `task:${isOverdue ? 'overdue' : 'due'}-reminder:${task.id}:${task.userId}:${task.dueDate}`;
      if (!(await this.redis.setIfAbsent(key, '1', REMEMBER_SECONDS))) continue;
      try {
        const about = [task.userId, task.code, task.id, task.projectId, task.dueDate] as const;
        if (isOverdue) await this.notifications.notifyTaskOverdue(...about);
        else await this.notifications.notifyTaskDueSoon(...about, task.dueDate === today);
        sent++;
      } catch (error) {
        await this.redis.del(key); // try again at the next check
        this.logger.warn(`Reminder for ${task.code} failed: ${String(error)}`);
      }
    }
    return sent;
  }
}
