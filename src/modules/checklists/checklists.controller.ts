import { Body, Controller, Delete, Get, Param, Patch, Post, UseInterceptors } from '@nestjs/common';
import { successResponse } from '../../common/response';
import { RequireProjectPermissions } from '../auth/decorators/project-permissions.decorator';
import { BoardChangeInterceptor } from '../realtime/board-change.interceptor';
import { CreateChecklistItemDto, UpdateChecklistItemDto } from './checklists.dto';
import { ChecklistsService } from './checklists.service';

@UseInterceptors(BoardChangeInterceptor)
@Controller('projects/:projectId/tasks/:taskId/checklist')
export class ChecklistsController {
  constructor(private readonly checklists: ChecklistsService) {}

  @RequireProjectPermissions('task.view')
  @Get()
  async list(@Param('projectId') projectId: string, @Param('taskId') taskId: string) {
    return successResponse({
      message: 'Checklist loaded',
      data: await this.checklists.list(projectId, taskId),
    });
  }

  @RequireProjectPermissions('task.update')
  @Post()
  async add(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Body() dto: CreateChecklistItemDto,
  ) {
    return successResponse({
      message: 'Checklist item added',
      data: await this.checklists.add(projectId, taskId, dto.title),
    });
  }

  @RequireProjectPermissions('task.update')
  @Patch(':itemId')
  async update(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateChecklistItemDto,
  ) {
    return successResponse({
      message: 'Checklist item updated',
      data: await this.checklists.update(projectId, taskId, itemId, dto),
    });
  }

  @RequireProjectPermissions('task.update')
  @Delete(':itemId')
  async remove(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Param('itemId') itemId: string,
  ) {
    return successResponse({
      message: 'Checklist item deleted',
      data: await this.checklists.remove(projectId, taskId, itemId),
    });
  }
}
