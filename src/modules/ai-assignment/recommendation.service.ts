import { CapacityService } from '../capacity/capacity.service';
import { IsBoolean, IsOptional } from 'class-validator';
import { TaskSkillsService } from './task-skills.service';
import { rankCatalogCandidates } from './catalog-ranking';
import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { IsISO8601, IsUUID } from 'class-validator';
import { Task } from '../tasks/entities/task.entity';
import { TaskHistory } from '../tasks/entities/task-history.entity';
import { Project } from '../projects/entities/project.entity';
import { ProjectMember } from '../projects/entities/project-member.entity';
import { User } from '../users/entities/user.entity';
import { AiAssignmentLog } from './entities/ai-assignment-log.entity';
import { Notification } from '../notifications/entities/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { AppException } from '../../common/exceptions/exception';
import { successResponse } from '../../common/response';
import { checkAssignmentVersion, isEligible } from './recommendation.contract';

export class AssignRecommendationDto {
  @IsOptional() @IsBoolean() allowOverload?: boolean;
  @IsUUID() recommendationId!: string;
  @IsUUID() userId!: string;
  @IsISO8601({ strict: true }) expectedTaskUpdatedAt!: string;
}

@Injectable()
export class RecommendationService {
  private readonly logger = new Logger(RecommendationService.name);
  constructor(private readonly db: DataSource, private readonly taskSkills: TaskSkillsService, private readonly notifications: NotificationsService, private readonly capacity: CapacityService) {}

  private async task(manager: EntityManager, projectId: string, taskId: string, lock = false) {
    const project = await manager.findOne(Project, { where: { id: projectId, archivedAt: IsNull() } });
    if (!project) throw new NotFoundException('Active project not found');
    const qb = manager.getRepository(Task).createQueryBuilder('task')
      .leftJoinAndSelect('task.taskType', 'taskType').leftJoinAndSelect('task.priority', 'priority')
      .leftJoinAndSelect('task.assignee', 'assignee').leftJoinAndSelect('task.status', 'status')
      .where('task.id = :taskId AND task.project_id = :projectId', {taskId, projectId});
    if (lock) qb.setLock('pessimistic_write', undefined, ['task']);
    const task = await qb.getOne();
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }

  private members(manager: EntityManager, projectId: string) {
    return manager.find(ProjectMember, { where: { project: { id: projectId } },
      relations: { user: true, role: { rolePermissions: { permission: true } } } });
  }

  private async authorize(manager: EntityManager, projectId: string, actorId: string) {
    const actor = await manager.findOneBy(User, {id: actorId, isActive: true});
    if (!actor) throw new ForbiddenException('Active account required');
    if (actor.systemRole !== 'ADMIN') {
      const membership = (await this.members(manager, projectId)).find(m => m.user.id === actorId);
      if (!membership?.role.rolePermissions.some(rp => rp.permission.code === 'task.assign'))
        throw new ForbiddenException('Task assignment permission required');
    }
    return actor;
  }

  async recommendAssignee(projectId: string, taskId: string, actor: AuthenticatedUser) {
    try {
    const log = await this.db.transaction('REPEATABLE READ', async tx => {
      await this.authorize(tx, projectId, actor.id);
      const task = await this.task(tx, projectId, taskId, true);
      const requirements = await this.taskSkills.readState(tx, taskId, task);
      if (!requirements.confirmed || requirements.stale || !requirements.skills.length)
        throw new AppException({statusCode:400,error:'AI_SKILLS_REQUIRED',message:'Review and confirm at least one current task skill before requesting suggestions.'});
      let snapshots = await rankCatalogCandidates(tx, projectId, taskId);
      const capacities = await this.capacity.forecasts(snapshots.map(s=>s.userId),task.startDate,task.dueDate,task,taskId,tx);
      for (const s of snapshots) {
        const capacity=capacities.get(s.userId)!; s.capacity=capacity;
        if (capacity.status === 'known') {
          const fit=capacity.capacityHours===0?0:Math.max(0,1-capacity.overloadHours/Math.max(capacity.proposedHours,1));
          s.scoreBreakdownJson.workloadScore=fit;
          s.finalScore=s.matchedSkillCount && s.availabilityHours ? Number((.7*Number(s.scoreBreakdownJson.skillMatch)+.2*fit+.1*Number(s.scoreBreakdownJson.overdueScore)).toFixed(4)):0;
        }
        s.reasonText+=capacity.status==='known' ? ` Date forecast: ${capacity.overbookedDays} overloaded working days; ${capacity.overloadHours} excess hours after allocation.` : ' Schedule/effort data is incomplete; date availability is not confirmed.';
      }
      snapshots=snapshots.sort((a,b)=>b.finalScore-a.finalScore||a.userId.localeCompare(b.userId)).slice(0,3);
      if (!snapshots.length) throw new AppException({statusCode:400,error:'AI_NO_CANDIDATES',message:'Add an active project member with permission to update tasks before requesting suggestions.'});
      const best = snapshots[0];
      return tx.save(AiAssignmentLog, tx.create(AiAssignmentLog, {
        task, recommendedUser:{id:best.userId}, finalScore:String(best.finalScore),
        reasonText:best.reasonText,scoreBreakdownJson:best.scoreBreakdownJson,
        candidatesJson:snapshots,algorithmVersion:'catalog-v2',requirementsRevision:requirements.revision,
        taskUpdatedAt:task.updatedAt,requestedByUserId:actor.id,
      }));
    });
    return successResponse({message:'Assignee suggestions generated',data:this.serialize(log)});
    } catch (error) {
      if ((error as {code?:string}).code === '40001') throw new ConflictException('Task changed concurrently. Review and recalculate suggestions.');
      throw error;
    }
  }

  private serialize(log: AiAssignmentLog) {
    const winner = log.candidatesJson![0];
    return {recommendationId: log.id, logId: log.id, generatedAt: log.createdAt.toISOString(),
      requirementsRevision: log.requirementsRevision, algorithmVersion: log.algorithmVersion, taskUpdatedAt: log.taskUpdatedAt!.toISOString(),
      recommendedUser: {id: winner.userId, fullName: winner.fullName, role: winner.role},
      finalScore: Number(log.finalScore), reasonText: log.reasonText,
      scoreBreakdownJson: log.scoreBreakdownJson, topCandidates: log.candidatesJson, requestedBy: log.requestedByUserId};
  }

  async latest(projectId: string, taskId: string, actor: AuthenticatedUser) {
    await this.authorize(this.db.manager, projectId, actor.id);
    await this.task(this.db.manager, projectId, taskId);
    const log = await this.db.getRepository(AiAssignmentLog).createQueryBuilder('log')
      .where('log.task_id = :taskId', {taskId}).andWhere('log.candidates_json IS NOT NULL')
      .orderBy('log.createdAt', 'DESC').addOrderBy('log.id', 'DESC').getOne();
    return successResponse({message: 'Latest assignee suggestions', data: log ? this.serialize(log) : null});
  }

  async assign(projectId: string, taskId: string, dto: AssignRecommendationDto, actor: AuthenticatedUser) {
    let result: {taskId: string; assigneeUserId: string; taskUpdatedAt: string; alreadyApplied: boolean; notificationId?: string};
    try {
      result = await this.db.transaction('SERIALIZABLE', async tx => {
        const actingUser = await this.authorize(tx, projectId, actor.id);
        const task = await this.task(tx, projectId, taskId, true);
        const log = await tx.getRepository(AiAssignmentLog).createQueryBuilder('log')
          .where('log.id = :id AND log.task_id = :taskId', {id: dto.recommendationId, taskId})
          .setLock('pessimistic_write').getOne();
        if (!log?.candidatesJson?.some(c => c.userId === dto.userId)) throw new ConflictException('Candidate is not in this recommendation');
        if (log.algorithmVersion !== 'catalog-v2') throw new ConflictException('Recalculate suggestions using confirmed task skills.');
        const requirements = await this.taskSkills.readState(tx, taskId, task);
        if (log.requirementsRevision !== requirements.revision || !requirements.confirmed || requirements.stale || !requirements.skills.length)
          throw new ConflictException('Task skill requirements changed. Review and recalculate.');
        const member = (await this.members(tx, projectId)).find(m => m.user.id === dto.userId);
        if (!member || !isEligible(member)) throw new ConflictException('Candidate is no longer eligible. Recalculate suggestions.');
        const alreadyApplied = checkAssignmentVersion(log, task.updatedAt, dto.expectedTaskUpdatedAt, dto.userId, task.assignee?.id ?? null);
        if (alreadyApplied) return {taskId, assigneeUserId: dto.userId, taskUpdatedAt: task.updatedAt.toISOString(), alreadyApplied};
        if (task.status.code !== 'done') await this.capacity.check(dto.userId,task,taskId,dto.allowOverload,tx);
        const previous = task.assignee;
        let notificationId: string | undefined;
        if (previous?.id !== dto.userId) {
          task.assignee = member.user;
          // Explicit millisecond timestamp gives clients an exact optimistic concurrency token.
          task.updatedAt = new Date(Math.max(Date.now(), task.updatedAt.getTime() + 1));
          await tx.save(Task, task);
          await tx.save(TaskHistory, tx.create(TaskHistory, {task, changedBy: actingUser, fieldName: 'assignee', oldValue: previous?.fullName ?? null, newValue: member.user.fullName}));
          const notification = await tx.save(Notification, tx.create(Notification, {
            user: member.user, type: 'task_assigned', title: 'Task assigned', message: `${actingUser.fullName} assigned ${task.taskCode} to you.`,
            relatedUrl: `/projects/${projectId}/tasks/${taskId}`, metadataJson: {projectId, taskId, recommendationId: log.id}, isRead: false, readAt: null,
          }));
          notificationId = notification.id;
        }
        log.appliedUserId = dto.userId; log.appliedTaskUpdatedAt = task.updatedAt;
        await tx.save(AiAssignmentLog, log);
        return {taskId, assigneeUserId: dto.userId, taskUpdatedAt: task.updatedAt.toISOString(), alreadyApplied: false, notificationId};
      });
    } catch (error) {
      if ((error as {code?: string}).code === '40001') throw new ConflictException('Task changed concurrently. Refresh and try again.');
      throw error;
    }
    if (result.notificationId) {
      try { await this.notifications.pushSavedNotification(result.notificationId); }
      catch { this.logger.warn('Assignment saved; notification socket delivery failed. Notification remains available in the inbox.'); }
    }
    const {notificationId: _notificationId, ...data} = result;
    return successResponse({message: 'Task assigned', data});
  }
}
