import { CandidateSnapshot } from '../recommendation.contract';
import { Entity, Column, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { Task } from '../../tasks/entities/task.entity';
import { User } from '../../users/entities/user.entity';

@Entity('ai_assignment_logs')
export class AiAssignmentLog extends BaseEntity {
  @ManyToOne(() => Task, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'task_id' })
  task!: Task;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'recommended_user_id' })
  recommendedUser!: User;

  @Column({ name: 'final_score', type: 'decimal', precision: 7, scale: 6, default: 0 })
  finalScore!: string;

  @Column({ name: 'reason_text', type: 'text', nullable: true })
  reasonText!: string | null;

  @Column({ name: 'score_breakdown_json', type: 'json', nullable: true })
  scoreBreakdownJson!: Record<string, unknown> | null;
  @Column({ name: 'candidates_json', type: 'jsonb', nullable: true })
  candidatesJson!: CandidateSnapshot[] | null;
  @Column({ name: 'algorithm_version', type: 'varchar', length: 100, nullable: true })
  algorithmVersion!: string | null;
  @Column({ name: 'requirements_revision', type: 'int', nullable: true })
  requirementsRevision!: number | null;
  @Column({ name: 'task_updated_at', type: 'timestamp', nullable: true })
  taskUpdatedAt!: Date | null;
  @Column({ name: 'requested_by_user_id', type: 'uuid', nullable: true })
  requestedByUserId!: string | null;
  @Column({ name: 'applied_user_id', type: 'uuid', nullable: true })
  appliedUserId!: string | null;
  @Column({ name: 'applied_task_updated_at', type: 'timestamp', nullable: true })
  appliedTaskUpdatedAt!: Date | null;
}
