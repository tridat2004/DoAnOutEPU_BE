import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AppErrors } from '../../common/exceptions/exception';
import { successResponse } from '../../common/response';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { Repository } from 'typeorm';
import { Task } from '../tasks/entities/task.entity';
import { SystemRole } from '../auth/constants/system-role.constant';
import { DashboardService } from '../dashboard/dashboard.service';
import { AiProjectSummaryPayload, AiProjectSummaryResponse } from './types/project-summary.types';
import { TaskComment } from '../tasks/entities/task-comment.entity';
import { TaskHistory } from '../tasks/entities/task-history.entity';
import {
  AiProjectRiskSummaryPayload,
  AiProjectRiskSummaryResponse,
  AiTaskRiskPayload,
  AiTaskRiskResponse,
} from './types/project-risk.types';
/** Longer than LLM_TOTAL_TIMEOUT_SECONDS (60s) in the AI service, so its retries can finish or fail first. */
const AI_ONE_SHOT_TIMEOUT_MS = 75000;

type ProjectDashboard = Awaited<ReturnType<DashboardService['getProjectDashboard']>>['data'];

function describeFailure(error: unknown) {
  const failure = error as { message?: string; response?: { status?: number; data?: unknown } };
  return `${failure?.response?.status ?? failure?.message} ${JSON.stringify(failure?.response?.data ?? '')}`;
}

@Injectable()
export class AiAssignmentService {
  private readonly logger = new Logger(AiAssignmentService.name);

  constructor(
    @InjectRepository(Task)
    private readonly taskRepository: Repository<Task>,

    @InjectRepository(TaskComment)
    private readonly taskCommentRepository: Repository<TaskComment>,

    @InjectRepository(TaskHistory)
    private readonly taskHistoryRepository: Repository<TaskHistory>,

    private readonly httpService: HttpService,
    private readonly dashboardService: DashboardService,
  ) {}

  async getProjectSummary(projectId: string) {
    const dashboardResponse = await this.dashboardService.getProjectDashboard(projectId, {
      id: 'System',
      email: '',
      username: '',
      fullName: '',
      isActive: true,
      systemRole: SystemRole.ADMIN,
    });
    const dashboardData = dashboardResponse.data;
    const payload = this.buildProjectSummaryPayload(dashboardData);
    const result = await this.callAiProjectSummaryService(payload);

    if (
      !result?.overallSummary ||
      !result?.projectHealth ||
      !Array.isArray(result?.topRisks) ||
      !Array.isArray(result?.recommendedActions)
    ) {
      throw AppErrors.aiAssignment.projectSummaryInvalid();
    }

    return successResponse({
      message: 'Project summary ready',
      data: result,
    });
  }
  private buildProjectSummaryPayload(dashboardData: ProjectDashboard): AiProjectSummaryPayload {
    return {
      project: {
        id: dashboardData.project.id,
        name: dashboardData.project.name,
        projectKey: dashboardData.project.projectKey,
        description: dashboardData.project.description || null,
      },
      taskSummary: {
        totalTasks: dashboardData.taskSummary.totalTasks,
        byStatus: dashboardData.taskSummary.byStatus.map((item) => ({
          code: item.code,
          name: item.name,
          count: item.count,
        })),
      },
      prioritySummary: dashboardData.prioritySummary.map((item) => ({
        code: item.code,
        name: item.name,
        count: item.count,
      })),
      workloadSummary: dashboardData.workloadSummary.map((item) => ({
        fullName: item.user.fullName,
        role: item.role.code,
        totalAssignedTasks: item.workload.totalAssignedTasks,
        openTasks: item.workload.openTasks,
        doneTasks: item.workload.doneTasks,
      })),
      dueSummary: {
        overdueTasks: dashboardData.dueSummary.overdueTasks,
        dueToday: dashboardData.dueSummary.dueToday,
        dueThisWeek: dashboardData.dueSummary.dueThisWeek,
      },
      aiUsageSummary: {
        totalRecommendations: dashboardData.aiUsageSummary.totalRecommendations,
        latestRecommendation: dashboardData.aiUsageSummary.latestRecommendation
          ? {
              taskCode: dashboardData.aiUsageSummary.latestRecommendation.taskCode,
              recommendedUserFullName:
                dashboardData.aiUsageSummary.latestRecommendation.recommendedUser.fullName,
              finalScore: dashboardData.aiUsageSummary.latestRecommendation.finalScore,
              reasonText: dashboardData.aiUsageSummary.latestRecommendation.reasonText,
              createdAt: dashboardData.aiUsageSummary.latestRecommendation.createdAt.toISOString(),
            }
          : null,
      },
      recentActivities: dashboardData.recentActivities.map((item) => ({
        fieldName: item.fieldName,
        oldValue: item.oldValue,
        newValue: item.newValue,
        taskCode: item.task.taskCode,
        taskTitle: item.task.title,
        changedByFullName: item.changedBy.fullName,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }
  private async callAiProjectSummaryService(
    payload: AiProjectSummaryPayload,
  ): Promise<AiProjectSummaryResponse> {
    const baseUrl = process.env.AI_AGENT_BASE_URL;

    if (!baseUrl) {
      throw AppErrors.aiAssignment.projectSummaryFailed();
    }

    try {
      const response = await firstValueFrom(
        this.httpService.post<AiProjectSummaryResponse>(
          `${baseUrl}/api/v1/project-summary`,
          payload,
          {
            timeout: AI_ONE_SHOT_TIMEOUT_MS,
          },
        ),
      );

      return response.data;
    } catch (error) {
      this.logger.warn(`AI project summary failed: ${describeFailure(error)}`);
      throw AppErrors.aiAssignment.projectSummaryFailed().causedBy(error);
    }
  }

  async getProjectRiskSummary(projectId: string) {
    const dashboardResponse = await this.dashboardService.getProjectDashboard(projectId, {
      id: 'system',
      email: '',
      username: '',
      fullName: '',
      isActive: true,
      systemRole: SystemRole.ADMIN,
    });

    const dashboarData = dashboardResponse.data;

    const task = await this.taskRepository.find({
      where: {
        project: { id: projectId },
      },
      relations: {
        status: true,
        priority: true,
        assignee: true,
        project: true,
      },
      order: {
        updatedAt: 'DESC',
      },
    });

    const payload = this.buildProjectRiskSummaryPayload(dashboarData, task);
    const result = await this.callAiProjectRiskSummaryService(payload);

    if (
      !result?.projectRiskLevel ||
      !Array.isArray(result?.topRisks) ||
      !Array.isArray(result?.overloadedMembers) ||
      !Array.isArray(result?.tasksNeedingAttention) ||
      !Array.isArray(result?.recommendedActions)
    ) {
      throw AppErrors.aiAssignment.projectRiskSummaryInvalid();
    }

    return successResponse({
      message: 'Risk summary ready',
      data: result,
    });
  }
  private buildProjectRiskSummaryPayload(
    dashboardData: ProjectDashboard,
    tasks: Task[],
  ): AiProjectRiskSummaryPayload {
    return {
      project: {
        id: dashboardData.project.id,
        name: dashboardData.project.name,
        projectKey: dashboardData.project.projectKey,
        description: dashboardData.project.description || null,
      },
      taskSummary: {
        totalTasks: dashboardData.taskSummary.totalTasks,
        byStatus: dashboardData.taskSummary.byStatus.map((item) => ({
          code: item.code,
          name: item.name,
          count: item.count,
        })),
      },
      prioritySummary: dashboardData.prioritySummary.map((item) => ({
        code: item.code,
        name: item.name,
        count: item.count,
      })),
      workloadSummary: dashboardData.workloadSummary.map((item) => ({
        fullName: item.user.fullName,
        role: item.role.code,
        totalAssignedTasks: item.workload.totalAssignedTasks,
        openTasks: item.workload.openTasks,
        doneTasks: item.workload.doneTasks,
      })),
      dueSummary: {
        overdueTasks: dashboardData.dueSummary.overdueTasks,
        dueToday: dashboardData.dueSummary.dueToday,
        dueThisWeek: dashboardData.dueSummary.dueThisWeek,
      },
      recentActivities: dashboardData.recentActivities.map((item) => ({
        fieldName: item.fieldName,
        oldValue: item.oldValue,
        newValue: item.newValue,
        taskCode: item.task.taskCode,
        taskTitle: item.task.title,
        changedByFullName: item.changedBy.fullName,
        createdAt: item.createdAt.toISOString(),
      })),
      tasks: tasks.map((task) => ({
        id: task.id,
        taskCode: task.taskCode,
        title: task.title,
        description: task.description || null,
        statusCode: task.status.code,
        statusName: task.status.name,
        priorityCode: task.priority.code,
        priorityName: task.priority.name,
        assigneeFullName: task.assignee?.fullName || null,
        dueDate: task.dueDate || null,
        estimatedHours: task.estimatedHours,
        updatedAt: task.updatedAt.toISOString(),
      })),
    };
  }

  private async callAiProjectRiskSummaryService(
    payload: AiProjectRiskSummaryPayload,
  ): Promise<AiProjectRiskSummaryResponse> {
    const baseUrl = process.env.AI_AGENT_BASE_URL;

    if (!baseUrl) {
      throw AppErrors.aiAssignment.projectRiskSummaryFailed();
    }

    try {
      const response = await firstValueFrom(
        this.httpService.post<AiProjectRiskSummaryResponse>(
          `${baseUrl}/api/v1/project-risk-summary`,
          payload,
          {
            timeout: AI_ONE_SHOT_TIMEOUT_MS,
          },
        ),
      );

      return response.data;
    } catch (error) {
      this.logger.warn(`AI project risk failed: ${describeFailure(error)}`);
      throw AppErrors.aiAssignment.projectRiskSummaryFailed().causedBy(error);
    }
  }

  async getTaskRisk(projectId: string, taskId: string) {
    const task = await this.taskRepository.findOne({
      where: {
        id: taskId,
        project: { id: projectId },
      },
      relations: {
        project: true,
        status: true,
        priority: true,
        assignee: true,
      },
    });

    if (!task) {
      throw AppErrors.task.taskNotFound();
    }

    const recentActivities = await this.taskHistoryRepository.find({
      where: {
        task: { id: taskId },
      },
      relations: {
        changedBy: true,
        task: true,
      },
      order: {
        createdAt: 'DESC',
      },
      take: 10,
    });

    const comments = await this.taskCommentRepository.find({
      where: {
        task: { id: taskId },
      },
      relations: {
        author: true,
        task: true,
      },
      order: {
        createdAt: 'DESC',
      },
      take: 10,
    });

    let workloadContext = {
      assigneeOpenTasks: null as number | null,
      assigneeDoneTasks: null as number | null,
    };

    if (task.assignee) {
      const workload = await this.taskRepository
        .createQueryBuilder('task')
        .leftJoin('task.status', 'status')
        .select(`SUM(CASE WHEN NOT status.is_done THEN 1 ELSE 0 END)`, 'openCount')
        .addSelect(`SUM(CASE WHEN status.is_done THEN 1 ELSE 0 END)`, 'doneCount')
        .where('task.project_id = :projectId', { projectId })
        .andWhere('task.assignee_user_id = :assigneeUserId', {
          assigneeUserId: task.assignee.id,
        })
        .getRawOne<{ openCount: string; doneCount: string }>();

      workloadContext = {
        assigneeOpenTasks: Number(workload?.openCount ?? 0),
        assigneeDoneTasks: Number(workload?.doneCount ?? 0),
      };
    }

    const payload = this.buildTaskRiskPayload(task, recentActivities, comments, workloadContext);

    const result = await this.callAiTaskRiskService(payload);

    if (
      !result?.taskRiskLevel ||
      !Array.isArray(result?.reasons) ||
      typeof result?.blockerSummary !== 'string' ||
      typeof result?.shouldEscalatePriority !== 'boolean' ||
      typeof result?.suggestedNextAction !== 'string'
    ) {
      throw AppErrors.aiAssignment.taskRiskInvalid();
    }

    return successResponse({
      message: 'Task risk ready',
      data: result,
    });
  }

  private buildTaskRiskPayload(
    task: Task,
    recentActivities: TaskHistory[],
    comments: TaskComment[],
    workloadContext: {
      assigneeOpenTasks: number | null;
      assigneeDoneTasks: number | null;
    },
  ): AiTaskRiskPayload {
    return {
      project: {
        id: task.project.id,
        name: task.project.name,
        projectKey: task.project.projectKey,
      },
      task: {
        id: task.id,
        taskCode: task.taskCode,
        title: task.title,
        description: task.description || null,
        statusCode: task.status.code,
        statusName: task.status.name,
        priorityCode: task.priority.code,
        priorityName: task.priority.name,
        assigneeFullName: task.assignee?.fullName || null,
        dueDate: task.dueDate || null,
        estimatedHours: task.estimatedHours,
        createdAt: task.createdAt.toISOString(),
        updatedAt: task.updatedAt.toISOString(),
      },
      recentActivities: recentActivities.map((item) => ({
        fieldName: item.fieldName,
        oldValue: item.oldValue,
        newValue: item.newValue,
        changedByFullName: item.changedBy.fullName,
        createdAt: item.createdAt.toISOString(),
      })),
      comments: comments.map((item) => ({
        authorFullName: item.author.fullName,
        content: item.content,
        createdAt: item.createdAt.toISOString(),
      })),
      workloadContext,
    };
  }

  private async callAiTaskRiskService(payload: AiTaskRiskPayload): Promise<AiTaskRiskResponse> {
    const baseUrl = process.env.AI_AGENT_BASE_URL;

    if (!baseUrl) {
      throw AppErrors.aiAssignment.taskRiskFailed();
    }

    try {
      const response = await firstValueFrom(
        this.httpService.post<AiTaskRiskResponse>(`${baseUrl}/api/v1/task-risk`, payload, {
          timeout: AI_ONE_SHOT_TIMEOUT_MS,
        }),
      );

      return response.data;
    } catch (error) {
      throw AppErrors.aiAssignment.taskRiskFailed().causedBy(error);
    }
  }
}
