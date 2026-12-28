import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Notification } from './entities/notification.entity';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { AppErrors, AppException } from '../../common/exceptions/exception';
import { successResponse } from '../../common/response';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationType } from './constants/notification-type.constant';
import { NotificationPreference } from './entities/notification-preference.entity';
import { SaveNotificationPreferenceDto } from './dto/save-notification-preference.dto';
import { assertMailConfigured, isMailConfigured, sendMail } from '../../shared/mail/mail';

type CreateNotificationInput = {
    type: string;
    title: string;
    message: string;
    relatedUrl?: string | null;
    metadataJson?: Record<string, unknown> | null;
};

@Injectable()
export class NotificationsService {
    private readonly logger = new Logger(NotificationsService.name);

    constructor(
        @InjectRepository(Notification)
        private readonly notificationRepository: Repository<Notification>,
        private readonly notificationsGateway: NotificationsGateway,
    ) { }

    async createNotification(userId: string, input: CreateNotificationInput) {
        try {
            const notification = this.notificationRepository.create({
                user: { id: userId } as any,
                type: input.type,
                title: input.title,
                message: input.message,
                relatedUrl: input.relatedUrl ?? null,
                metadataJson: input.metadataJson ?? null,
                isRead: false,
                readAt: null,
            });

            return await this.notificationRepository.save(notification);
        } catch (error) {
            if (error instanceof AppException) {
                throw error;
            }
            throw AppErrors.notification.notificationCreationFailed().causedBy(error);
        }
    }

    async createAndPush(userId: string, input: CreateNotificationInput) {
        const saved = await this.createNotification(userId, input);

        return this.pushSavedNotification(saved.id);
    }

    async pushSavedNotification(notificationId: string) {
        const reloaded = await this.notificationRepository.findOne({
            where: { id: notificationId },
            relations: { user: true },
        });

        if (!reloaded) {
            throw AppErrors.notification.notificationCreationFailed();
        }

        const userId = reloaded.user.id;
        const wanted = await this.preferences.findOneBy({ userId, type: reloaded.type });
        // In the background: a slow or broken mail server must not hold up or fail the action behind the notification.
        if (wanted?.email) void this.email(reloaded);
        if (wanted && !wanted.inApp) {
            await this.notificationRepository.delete(notificationId);
            return null;
        }

        const payload = this.serializeNotification(reloaded);
        this.notificationsGateway.pushToUser(userId, payload);

        const unreadCount = await this.getUnreadCountValue(userId);
        this.notificationsGateway.pushUnreadCount(userId, unreadCount);

        return reloaded;
    }

    async getPreferences(currentUser: AuthenticatedUser) {
        const saved = await this.preferences.findBy({ userId: currentUser.id });
        return successResponse({
            message: 'Notification settings loaded',
            data: {
                emailAvailable: isMailConfigured(),
                items: Object.values(NotificationType).map((type) => {
                    const own = saved.find((item) => item.type === type);
                    return { type, inApp: own?.inApp ?? true, email: own?.email ?? false };
                }),
            },
        });
    }

    async savePreference(currentUser: AuthenticatedUser, { type, inApp, email }: SaveNotificationPreferenceDto) {
        if (email) assertMailConfigured('Email notifications');
        await this.preferences.upsert({ userId: currentUser.id, type, inApp, email }, ['userId', 'type']);
        return successResponse({ message: 'Notification settings saved', data: { type, inApp, email } });
    }

    async getMyNotifications(
        currentUser: AuthenticatedUser,
        query: ListNotificationsDto,
    ) {
        try {
            const page = query.page ?? 1;
            const limit = query.limit ?? 20;

            const qb = this.notificationRepository
                .createQueryBuilder('notification')
                .leftJoinAndSelect('notification.user', 'user')
                .where('user.id = :userId', { userId: currentUser.id });

            if (query.isRead !== undefined) {
                qb.andWhere('notification.isRead = :isRead', {
                    isRead: query.isRead,
                });
            }

            if (query.type) {
                qb.andWhere('notification.type = :type', {
                    type: query.type,
                });
            }

            qb.orderBy('notification.createdAt', 'DESC')
                .skip((page - 1) * limit)
                .take(limit);

            const [items, total] = await qb.getManyAndCount();

            return successResponse({
                message: 'Get notifications list successfully',
                data: {
                    items: items.map((item) => this.serializeNotification(item)),
                    pagination: {
                        page,
                        limit,
                        total,
                        totalPage: Math.ceil(total / limit),
                    },
                },
            });
        } catch (error) {
            console.error('NOTIFICATION_ERROR:', error);
            throw AppErrors.notification.notificationLoadFailed().causedBy(error);
        }
    }

    async getUnreadCount(currentUser: AuthenticatedUser) {
        const unreadCount = await this.getUnreadCountValue(currentUser.id);

        return successResponse({
            message: 'Get unread count successfully',
            data: { unreadCount },
        });
    }

    async markAsRead(notificationId: string, currentUser: AuthenticatedUser) {
        const notification = await this.notificationRepository.findOne({
            where: {
                id: notificationId,
                user: { id: currentUser.id },
            },
            relations: {
                user: true,
            },
        });

        if (!notification) {
            throw AppErrors.notification.notificationNotFound();
        }

        if (notification.isRead) {
            return successResponse({
                message: 'Notification has been marked as read',
                data: this.serializeNotification(notification),
            });
        }

        try {
            notification.isRead = true;
            notification.readAt = new Date();

            const saved = await this.notificationRepository.save(notification);

            const payload = this.serializeNotification(saved);
            this.notificationsGateway.pushUpdateNotification(currentUser.id, payload);

            const unreadCount = await this.getUnreadCountValue(currentUser.id);
            this.notificationsGateway.pushUnreadCount(currentUser.id, unreadCount);

            return successResponse({
                message: 'Mark notification as read successfully',
                data: payload,
            });
        } catch (error) {
            console.error('NOTIFICATION_ERROR:', error);
            throw AppErrors.notification.notificationReadFailed().causedBy(error);
        }
    }

    async markAllAsRead(currentUser: AuthenticatedUser) {
        try {
            await this.notificationRepository
                .createQueryBuilder()
                .update(Notification)
                .set({
                    isRead: true,
                    readAt: () => 'CURRENT_TIMESTAMP',
                })
                .where('user_id = :userId', { userId: currentUser.id })
                .andWhere('is_read = :isRead', { isRead: false })
                .execute();

            const unreadCount = await this.getUnreadCountValue(currentUser.id);

            this.notificationsGateway.pushUnreadCount(currentUser.id, unreadCount);
            this.notificationsGateway.pushMarkedAllAsRead(currentUser.id);

            return successResponse({
                message: 'Mark all notifications as read successfully',
                data: {
                    unreadCount,
                },
            });
        } catch (error) {
            console.error('NOTIFICATION_ERROR:', error);
            throw AppErrors.notification.notificationReadFailed().causedBy(error);
        }
    }

    async deleteNotification(
        notificationId: string,
        currentUser: AuthenticatedUser,
    ) {
        const notification = await this.notificationRepository.findOne({
            where: {
                id: notificationId,
                user: { id: currentUser.id },
            },
            relations: {
                user: true,
            },
        });

        if (!notification) {
            throw AppErrors.notification.notificationNotFound();
        }

        try {
            await this.notificationRepository.delete(notificationId);

            this.notificationsGateway.pushDeletedNotification(
                currentUser.id,
                notificationId,
            );

            const unreadCount = await this.getUnreadCountValue(currentUser.id);
            this.notificationsGateway.pushUnreadCount(currentUser.id, unreadCount);

            return successResponse({
                message: 'Delete notification successfully',
                data: {
                    id: notificationId,
                },
            });
        } catch (error) {
            console.error('NOTIFICATION_ERROR:', error);
            throw AppErrors.notification.notificationDeleteFailed().causedBy(error);
        }
    }

    async notifyTaskAssigned(
        userId: string,
        taskCode: string,
        taskId: string,
        projectId: string,
    ) {
        return this.createAndPush(userId, {
            type: NotificationType.TASK_ASSIGNED,
            title: 'You have been assigned a new task',
            message: `You have been assigned ${taskCode}`,
            relatedUrl: `/projects/${projectId}/tasks/${taskId}`,
            metadataJson: {
                taskId,
                taskCode,
                projectId,
            },
        });
    }

    async notifyTaskCommented(
        userId: string,
        actorName: string,
        taskCode: string,
        taskId: string,
        projectId: string,
    ) {
        return this.createAndPush(userId, {
            type: NotificationType.TASK_COMMENTED,
            title: 'New comment on task',
            message: `${actorName} commented on ${taskCode}`,
            relatedUrl: `/projects/${projectId}/tasks/${taskId}`,
            metadataJson: {
                actorName,
                taskId,
                taskCode,
                projectId,
            },
        });
    }

    async notifyTaskMentioned(
        userId: string,
        actorName: string,
        taskCode: string,
        taskId: string,
        projectId: string,
    ) {
        return this.createAndPush(userId, {
            type: NotificationType.TASK_MENTIONED,
            title: 'You were mentioned in a comment',
            message: `${actorName} mentioned you on ${taskCode}`,
            relatedUrl: `/projects/${projectId}/tasks/${taskId}`,
            metadataJson: { actorName, taskId, taskCode, projectId },
        });
    }

    async notifyTaskDueSoon(
        userId: string,
        taskCode: string,
        taskId: string,
        projectId: string,
        dueDate: string,
        isToday: boolean,
    ) {
        return this.createAndPush(userId, {
            type: NotificationType.TASK_DUE_SOON,
            title: isToday ? 'Task due today' : 'Task due tomorrow',
            message: `${taskCode} is due ${isToday ? 'today' : 'tomorrow'} and is not done yet`,
            relatedUrl: `/projects/${projectId}/tasks/${taskId}`,
            metadataJson: { taskId, taskCode, projectId, dueDate },
        });
    }

    async notifyTaskOverdue(
        userId: string,
        taskCode: string,
        taskId: string,
        projectId: string,
        dueDate: string,
    ) {
        const [year, month, day] = dueDate.split('-');
        return this.createAndPush(userId, {
            type: NotificationType.TASK_OVERDUE,
            title: 'Task is overdue',
            message: `${taskCode} was due on ${day}/${month}/${year} and is not done yet`,
            relatedUrl: `/projects/${projectId}/tasks/${taskId}`,
            metadataJson: { taskId, taskCode, projectId, dueDate },
        });
    }

    async notifyTaskCompleted(
        userId: string,
        actorName: string,
        taskCode: string,
        taskId: string,
        projectId: string,
    ) {
        return this.createAndPush(userId, {
            type: NotificationType.TASK_COMPLETED,
            title: 'Task completed',
            message: `${actorName} finished ${taskCode}, which you created`,
            relatedUrl: `/projects/${projectId}/tasks/${taskId}`,
            metadataJson: { actorName, taskId, taskCode, projectId },
        });
    }

    async notifyProjectMemberAdded(
        userId: string,
        projectName: string,
        projectId: string,
    ) {
        return this.createAndPush(userId, {
            type: NotificationType.PROJECT_MEMBER_ADDED,
            title: 'You have been added to project',
            message: `You have been added to project ${projectName}`,
            relatedUrl: `/projects/${projectId}/members`,
            metadataJson: {
                projectId,
                projectName,
            },
        });
    }

    async notifyInvitationAccepted(
        userId: string,
        memberName: string,
        projectName: string,
        projectId: string,
    ) {
        return this.createAndPush(userId, {
            type: NotificationType.PROJECT_INVITATION_ACCEPTED,
            title: 'Invitation accepted',
            message: `${memberName} joined project ${projectName}`,
            relatedUrl: `/projects/${projectId}/members`,
            metadataJson: { memberName, projectId, projectName },
        });
    }

    async notifyTaskDeadlineChanged(
        userId: string,
        taskCode: string,
        taskId: string,
        projectId: string,
        dueDate: Date | string | null,
    ) {
        return this.createAndPush(userId, {
            type: NotificationType.TASK_DEADLINE_CHANGED,
            title: 'Task deadline has changed',
            message: `Deadline for ${taskCode} has been updated`,
            relatedUrl: `/projects/${projectId}/tasks/${taskId}`,
            metadataJson: {
                taskId,
                taskCode,
                projectId,
                dueDate,
            },
        });
    }

    private get preferences() {
        return this.notificationRepository.manager.getRepository(NotificationPreference);
    }

    private async email({ user, title, message, relatedUrl }: Notification) {
        try {
            assertMailConfigured('Email notifications');
            const link = (path: string) => new URL(path, process.env.APP_WEB_URL).toString();
            await sendMail(
                user.email,
                title,
                `${message}.\n${relatedUrl ? `\nOpen it: ${link(relatedUrl)}\n` : ''}\nYou turned on emails for this kind of notification. Change this in your profile: ${link('/hub/profile-display')}`,
            );
        } catch (error) {
            this.logger.warn(`Notification email failed: ${String(error)}`);
        }
    }

    private async getUnreadCountValue(userId: string) {
        return this.notificationRepository.count({
            where: {
                user: { id: userId },
                isRead: false,
            },
        });
    }

    private serializeNotification(notification: Notification) {
        return {
            id: notification.id,
            type: notification.type,
            title: notification.title,
            message: notification.message,
            relatedUrl: notification.relatedUrl,
            metadataJson: notification.metadataJson,
            isRead: notification.isRead,
            readAt: notification.readAt,
            createdAt: notification.createdAt,
            updatedAt: notification.updatedAt,
        };
    }
}