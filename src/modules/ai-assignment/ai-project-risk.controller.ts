import { AiLimited } from '../../common/guards/rate-limit.guard';
import { Controller, Get, Param } from '@nestjs/common';
import { AiAssignmentService } from './ai-assignment.service';
import { RequireProjectPermissions } from '../auth/decorators/project-permissions.decorator';

@Controller('projects/:projectId/ai')
export class AiProjectRiskController {
  constructor(
    private readonly aiAssignmentService: AiAssignmentService,
  ) {}

  @RequireProjectPermissions('project.view')
  @AiLimited()
  @Get('risk-summary')
  getProjectRiskSummary(@Param('projectId') projectId: string) {
    return this.aiAssignmentService.getProjectRiskSummary(projectId);
  }

  @RequireProjectPermissions('task.view')
  @AiLimited()
  @Get('tasks/:taskId/risk')
  getTaskRisk(
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
  ) {
    return this.aiAssignmentService.getTaskRisk(projectId, taskId);
  }
}