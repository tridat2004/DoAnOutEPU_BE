import { AiLimited } from '../../common/guards/rate-limit.guard';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseInterceptors } from '@nestjs/common';
import { RecommendationService, AssignRecommendationDto } from './recommendation.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequireProjectPermissions } from '../auth/decorators/project-permissions.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { BoardChangeInterceptor } from '../realtime/board-change.interceptor';

@Controller('projects/:projectId/tasks/:taskId/ai')
export class AiRecommendationController {
  constructor(private readonly aiAssignmentService: RecommendationService) {}

  @RequireProjectPermissions('task.assign')
  @AiLimited()
  @Post('recommend')
  recommendAssignee(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.aiAssignmentService.recommendAssignee(projectId, taskId, currentUser);
  }

  @RequireProjectPermissions('task.assign')
  @Get('recommendations/latest')
  latest(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.aiAssignmentService.latest(projectId, taskId, user);
  }
  @RequireProjectPermissions('task.assign')
  @UseInterceptors(BoardChangeInterceptor)
  @Post('assign')
  assign(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: AssignRecommendationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.aiAssignmentService.assign(projectId, taskId, dto, user);
  }
}
