import { AiLimited } from '../../common/guards/rate-limit.guard';
import { Body, Controller, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { RequireProjectPermissions } from '../auth/decorators/project-permissions.decorator';
import { successResponse } from '../../common/response';
import { SprintPlanDto, SprintPlanService } from './sprint-plan.service';

@Controller('projects/:projectId/ai')
export class SprintPlanController {
  constructor(private readonly service: SprintPlanService) {}

  /** Runs the AI planning agent. Read-only: it proposes assignments; applying them uses the normal task update API. */
  @RequireProjectPermissions('task.assign')
  @AiLimited()
  @Post('sprint-plan')
  async plan(@Param('projectId', ParseUUIDPipe) projectId: string, @Body() dto: SprintPlanDto) {
    return successResponse({
      message: 'Review the proposed plan before applying it',
      data: await this.service.plan(projectId, dto),
    });
  }

  /** Same agent, streamed as NDJSON (`thinking` / `step` events, then `result` or `error`). */
  @RequireProjectPermissions('task.assign')
  @AiLimited()
  @Post('sprint-plan/stream')
  async stream(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: SprintPlanDto,
    @Res() res: Response,
  ) {
    await this.service.stream(projectId, dto, res);
  }
}
