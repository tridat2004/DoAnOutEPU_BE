import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UseInterceptors,
} from '@nestjs/common';
import { successResponse } from '../../common/response';
import { RequireProjectPermissions } from '../auth/decorators/project-permissions.decorator';
import { BoardChangeInterceptor } from '../realtime/board-change.interceptor';
import { SaveLabelDto, SetTaskLabelsDto } from './labels.dto';
import { LabelsService } from './labels.service';

@UseInterceptors(BoardChangeInterceptor)
@Controller('projects/:projectId')
export class LabelsController {
  constructor(private readonly labels: LabelsService) {}

  @RequireProjectPermissions('task.view')
  @Get('labels')
  async list(@Param('projectId') projectId: string) {
    return successResponse({ message: 'Labels loaded', data: await this.labels.list(projectId) });
  }

  @RequireProjectPermissions('board.manage')
  @Post('labels')
  async create(@Param('projectId') projectId: string, @Body() dto: SaveLabelDto) {
    return successResponse({
      message: 'Label created',
      data: await this.labels.create(projectId, dto),
    });
  }

  @RequireProjectPermissions('board.manage')
  @Patch('labels/:labelId')
  async update(
    @Param('projectId') projectId: string,
    @Param('labelId') labelId: string,
    @Body() dto: SaveLabelDto,
  ) {
    return successResponse({
      message: 'Label updated',
      data: await this.labels.update(projectId, labelId, dto),
    });
  }

  @RequireProjectPermissions('board.manage')
  @Delete('labels/:labelId')
  async remove(@Param('projectId') projectId: string, @Param('labelId') labelId: string) {
    return successResponse({
      message: 'Label deleted',
      data: await this.labels.remove(projectId, labelId),
    });
  }

  @RequireProjectPermissions('task.view')
  @Get('tasks/:taskId/labels')
  async ofTask(@Param('projectId') projectId: string, @Param('taskId') taskId: string) {
    return successResponse({
      message: 'Task labels loaded',
      data: await this.labels.ofTask(projectId, taskId),
    });
  }

  @RequireProjectPermissions('task.update')
  @Put('tasks/:taskId/labels')
  async setForTask(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Body() dto: SetTaskLabelsDto,
  ) {
    return successResponse({
      message: 'Task labels updated',
      data: await this.labels.setForTask(projectId, taskId, dto.labelIds),
    });
  }
}
