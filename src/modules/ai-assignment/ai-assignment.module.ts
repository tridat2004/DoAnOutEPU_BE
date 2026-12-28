import { CapacityModule } from '../capacity/capacity.module';
import { TaskSkillsController } from './task-skills.controller';
import { SprintPlanController } from './sprint-plan.controller';
import { SprintPlanService } from './sprint-plan.service';
import { TaskSkillsService } from './task-skills.service';
import { TalentModule } from '../talent/talent.module';
import { ProjectDraftController } from './project-draft.controller';
import { ProjectDraftService } from './project-draft.service';
import { RecommendationService } from './recommendation.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiHttpModule } from './ai-http.module';

import { AiAssignmentService } from './ai-assignment.service';
import { AiAssignmentController } from './ai-assignment.controller';
import { AiRecommendationController } from './ai-recommendation.controller';

import { UserSkill } from './entities/user-skill.entity';
import { AiAssignmentLog } from './entities/ai-assignment-log.entity';
import { User } from '../users/entities/user.entity';
import { Task } from '../tasks/entities/task.entity';
import { Project } from '../projects/entities/project.entity';
import { ProjectMember } from '../projects/entities/project-member.entity';
import { TasksModule } from '../tasks/tasks.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AiProjectSummaryController } from './ai-project-summary.controller';
import { TaskType } from '../tasks/entities/task-type.entity';
import { Priority } from '../tasks/entities/priority.entity';
import { TaskStatus } from '../tasks/entities/task-status.entity';
import { DashboardModule } from '../dashboard/dashboard.module';
import { AiProjectRiskController } from './ai-project-risk.controller';
import { TaskComment } from '../tasks/entities/task-comment.entity';
import { TaskHistory } from '../tasks/entities/task-history.entity';
import { RealtimeModule } from '../realtime/realtime.module';
@Module({
  imports: [
    CapacityModule,
    TalentModule,
    AiHttpModule,
    TasksModule,
    NotificationsModule,
    DashboardModule,
    RealtimeModule,
    TypeOrmModule.forFeature([
      UserSkill,
      AiAssignmentLog,
      User,
      Task,
      Project,
      ProjectMember,
      TaskType,
      Priority,
      TaskStatus,
      TaskComment,
      TaskHistory,
    ]),
  ],
  controllers: [
    TaskSkillsController,
    ProjectDraftController,
    AiAssignmentController,
    AiRecommendationController,
    AiProjectSummaryController,
    AiProjectRiskController,
    SprintPlanController,
  ],
  providers: [
    SprintPlanService,
    TaskSkillsService,
    ProjectDraftService,
    AiAssignmentService,
    RecommendationService,
  ],
  exports: [AiAssignmentService, TypeOrmModule],
})
export class AiAssignmentModule {}
