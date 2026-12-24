import { AiLimited } from '../../common/guards/rate-limit.guard';
import { Controller, Get, Param } from '@nestjs/common';
import { AiAssignmentService } from './ai-assignment.service';
import { RequireProjectPermissions } from '../auth/decorators/project-permissions.decorator';

@Controller('projects/:projectId/ai')
export class AiProjectSummaryController {
  constructor(
    private readonly aiAssignmentService: AiAssignmentService,
  ) {}

  @RequireProjectPermissions('project.view')
  @AiLimited()
  @Get('summary')
  getProjectSummary(@Param('projectId') projectId: string) {
    return this.aiAssignmentService.getProjectSummary(projectId);
  }
}