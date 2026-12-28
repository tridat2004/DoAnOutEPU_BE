import { AiLimited } from '../../common/guards/rate-limit.guard';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { RequireProjectPermissions } from '../auth/decorators/project-permissions.decorator';
import { successResponse } from '../../common/response';
import { TaskSkillsService } from './task-skills.service';
import { SaveTaskSkillsDto, SuggestTaskSkillsDto } from './task-skills.dto';
@Controller('projects/:projectId/tasks/:taskId/skills')
export class TaskSkillsController {
  constructor(private readonly service: TaskSkillsService) {}
  @RequireProjectPermissions('task.view')
  @Get()
  async get(
    @Param('projectId', ParseUUIDPipe) p: string,
    @Param('taskId', ParseUUIDPipe) t: string,
    @CurrentUser() u: AuthenticatedUser,
  ) {
    return successResponse({ message: 'Task skills', data: await this.service.get(p, t, u.id) });
  }
  @RequireProjectPermissions('task.assign')
  @Put()
  async save(
    @Param('projectId', ParseUUIDPipe) p: string,
    @Param('taskId', ParseUUIDPipe) t: string,
    @CurrentUser() u: AuthenticatedUser,
    @Body() dto: SaveTaskSkillsDto,
  ) {
    return successResponse({
      message: 'Requirements confirmed',
      data: await this.service.save(p, t, u.id, dto),
    });
  }
  @RequireProjectPermissions('task.assign')
  @AiLimited()
  @Post('suggest')
  async suggest(
    @Param('projectId', ParseUUIDPipe) p: string,
    @Param('taskId', ParseUUIDPipe) t: string,
    @CurrentUser() u: AuthenticatedUser,
    @Body() dto: SuggestTaskSkillsDto,
  ) {
    return successResponse({
      message: 'Review suggested skills before confirming',
      data: await this.service.suggest(p, t, u.id, dto),
    });
  }
}
