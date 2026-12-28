import {
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import * as cookie from 'cookie';
import { SOCKET_OPTIONS } from '../../common/web-origin';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { JwtPayload } from '../auth/types/jwt-payload.types';
import { UsersService } from '../users/users.service';

export type AuthenticatedSocket = Omit<Socket, 'data'> & {
  data: {
    user?: AuthenticatedUser;
    /** Set as soon as the socket connects, so messages that arrive during the check can wait for it. */
    authenticated?: Promise<AuthenticatedUser | undefined>;
  };
};
@WebSocketGateway(SOCKET_OPTIONS)
export class NotificationsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(NotificationsGateway.name);
  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {}

  private userRoom(userId: string) {
    return `user:${userId}`;
  }
  async handleConnection(@ConnectedSocket() client: AuthenticatedSocket) {
    try {
      const authentication = this.validateAccessToken(this.extractAccessToken(client));
      client.data.authenticated = authentication.catch(() => undefined);

      const user = await authentication;

      client.data.user = user;
      await client.join(this.userRoom(user.id));

      client.emit('notification:connected', {
        userId: user.id,
        message: 'Connected to notifications gateway',
      });

      this.logger.log(`User ${user.id} connected to notifications gateway`);
    } catch (error) {
      this.logger.warn(`Notification socket rejected: ${String(error)}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(@ConnectedSocket() client: AuthenticatedSocket) {
    const userId = client.data.user?.id;
    if (userId) {
      this.logger.log(`User ${userId} disconnected from notifications gateway`);
    }
  }

  /** Closes every connection of the user, for example when the account is suspended. */
  disconnectUser(userId: string) {
    this.server?.in(this.userRoom(userId)).disconnectSockets(true);
  }

  pushToUser(userId: string, payload: unknown) {
    this.server.to(this.userRoom(userId)).emit('notification:new', payload);
  }

  pushUnreadCount(userId: string, unreadCount: number) {
    this.server.to(this.userRoom(userId)).emit('notification:unreadCount', { unreadCount });
  }

  pushUpdateNotification(userId: string, payload: unknown) {
    this.server.to(this.userRoom(userId)).emit('notification:update', payload);
  }

  pushDeletedNotification(userId: string, notificationId: string) {
    this.server.to(this.userRoom(userId)).emit('notification:deleted', { id: notificationId });
  }
  pushMarkedAllAsRead(userId: string) {
    this.server.to(this.userRoom(userId)).emit('notification:read-all', {
      message: 'All notifications marked as read',
    });
  }
  private extractAccessToken(client: AuthenticatedSocket): string | undefined {
    const rawCookie = client.handshake.headers.cookie;
    if (!rawCookie) {
      return undefined;
    }

    const parsed = cookie.parse(rawCookie);
    return parsed.access_token;
  }

  private async validateAccessToken(accessToken: string | undefined): Promise<AuthenticatedUser> {
    if (!accessToken) {
      throw new Error('Missing access token');
    }

    const accessSecret = process.env.JWT_ACCESS_SECRET;
    if (!accessSecret) {
      throw new Error('JWT access secret is not configured');
    }

    let payload: JwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(accessToken, {
        secret: accessSecret,
      });
    } catch {
      throw new Error('Invalid access token');
    }

    if (payload.type !== 'access') {
      throw new Error('Invalid token type');
    }

    const user = await this.usersService.findById(payload.sub);
    if (!user) {
      throw new Error('User not found');
    }

    if (!user.isActive) {
      throw new Error('User is inactive');
    }

    return {
      id: user.id,
      email: user.email,
      username: user.username,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl,
      isActive: user.isActive,
      systemRole: user.systemRole,
    };
  }
}
