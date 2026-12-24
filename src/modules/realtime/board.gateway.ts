import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server } from 'socket.io';
import { validate as validateUUID } from 'uuid';
import { SystemRole } from '../auth/constants/system-role.constant';
import { AuthenticatedSocket } from '../notifications/notifications.gateway';
import { ProjectMembersService } from '../projects/project-members.service';

/**
 * Tells everyone viewing a project board that it changed. The event carries no task data: each
 * browser refetches through the API, so permissions are always checked there.
 * Shares the namespace (and authentication) of NotificationsGateway.
 */
@WebSocketGateway({ namespace: '/notifications', cors: { origin: true, credentials: true } })
export class BoardGateway {
  @WebSocketServer()
  server?: Server;

  constructor(private readonly projectMembersService: ProjectMembersService) {}

  private room(projectId: string) {
    return `board:${projectId}`;
  }

  @SubscribeMessage('board:join')
  async join(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { projectId?: unknown },
  ) {
    const user = await client.data.authenticated;
    const projectId = body?.projectId;
    if (!user || typeof projectId !== 'string' || !validateUUID(projectId)) {
      return { joined: false };
    }

    if (user.systemRole !== SystemRole.ADMIN) {
      const member = await this.projectMembersService.findByProjectAndUser(projectId, user.id);
      const canView = member?.role?.rolePermissions?.some(
        (rolePermission) => rolePermission.permission.code === 'task.view',
      );
      if (!member?.project || !canView) return { joined: false };
    }

    await client.join(this.room(projectId));
    return { joined: true };
  }

  @SubscribeMessage('board:leave')
  async leave(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { projectId?: unknown },
  ) {
    if (typeof body?.projectId === 'string') await client.leave(this.room(body.projectId));
  }

  boardChanged(projectId: string) {
    this.server?.to(this.room(projectId)).emit('board:changed', { projectId });
  }
}
