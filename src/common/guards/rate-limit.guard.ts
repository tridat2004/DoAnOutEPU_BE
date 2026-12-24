import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { RedisService } from '../../shared/redis/redis.service';
import { AppErrors } from '../exceptions/exception';

const WINDOW_SECONDS = 60;
const AI_LIMITED = 'aiLimited';

/** Marks a route that calls the AI service. All marked routes share one allowance per user. */
export const AiLimited = () => SetMetadata(AI_LIMITED, true);

/** Broad limit for every route, counted by address because it runs before sign-in is checked. */
@Injectable()
export class IpRateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext) {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request>();
    const limit = Number(process.env.RATE_LIMIT_PER_MINUTE) || 600;
    const count = await this.redis.incrementWithExpiry(`rate:ip:${request.ip}`, WINDOW_SECONDS);
    if (count > limit) {
      retryLater(context);
      throw AppErrors.common.tooManyRequests();
    }
    return true;
  }
}

/** Runs after sign-in and permissions, so only calls that would reach the AI are counted. */
@Injectable()
export class AiRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext) {
    if (context.getType() !== 'http') return true;
    if (!this.reflector.get<boolean | undefined>(AI_LIMITED, context.getHandler())) return true;
    const { user } = context.switchToHttp().getRequest<Request & { user: { id: string } }>();
    const limit = Number(process.env.AI_RATE_LIMIT_PER_MINUTE) || 10;
    const count = await this.redis.incrementWithExpiry(`rate:ai:${user.id}`, WINDOW_SECONDS);
    if (count > limit) {
      retryLater(context);
      throw AppErrors.common.tooManyAiRequests();
    }
    return true;
  }
}

function retryLater(context: ExecutionContext) {
  context.switchToHttp().getResponse<Response>().setHeader('Retry-After', WINDOW_SECONDS);
}
