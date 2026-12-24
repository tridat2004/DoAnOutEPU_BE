import { Module } from '@nestjs/common';
import { RedisService } from '../../shared/redis/redis.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { DueRemindersService } from './due-reminders.service';

@Module({ imports: [NotificationsModule], providers: [DueRemindersService, RedisService] })
export class RemindersModule {}
