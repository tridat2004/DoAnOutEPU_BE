import { Body, Controller, Delete, Get, Param, Patch, Put, Query } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { SaveNotificationPreferenceDto } from './dto/save-notification-preference.dto';

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
  ) {}

  @Get()
  getMyNotifications(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() query: ListNotificationsDto,
  ) {
    return this.notificationsService.getMyNotifications(currentUser, query);
  }

  @Get('unread-count')
  getUnreadCount(@CurrentUser() currentUser: AuthenticatedUser) {
    return this.notificationsService.getUnreadCount(currentUser);
  }

  @Get('preferences')
  getPreferences(@CurrentUser() currentUser: AuthenticatedUser) {
    return this.notificationsService.getPreferences(currentUser);
  }

  @Put('preferences')
  savePreference(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: SaveNotificationPreferenceDto,
  ) {
    return this.notificationsService.savePreference(currentUser, dto);
  }

  @Patch(':notificationId/read')
  markAsRead(
    @Param('notificationId') notificationId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.notificationsService.markAsRead(notificationId, currentUser);
  }

  @Patch('read-all')
  markAllAsRead(@CurrentUser() currentUser: AuthenticatedUser) {
    return this.notificationsService.markAllAsRead(currentUser);
  }

  @Delete(':notificationId')
  deleteNotification(
    @Param('notificationId') notificationId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.notificationsService.deleteNotification(
      notificationId,
      currentUser,
    );
  }
}