import { IfPresent, Trim } from '../../../common/validation/decorators';
import { IsBoolean, Max } from 'class-validator';
import { IsInt, IsDateString, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

export class UpdateTaskDto {
  @IsOptional() @IsDateString() startDate?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000) remainingHours?: number | null;
  @IsOptional() @IsBoolean() allowOverload?: boolean;

  @IfPresent()
  @Trim()
  @IsString({ message: 'Title must be text' })
  @MaxLength(255, { message: 'Title must be at most 255 characters' })
  title?: string;

  @IsOptional()
  @IsString({ message: 'Description must be text' })
  description?: string;

  /** The description the editor started from. When it is no longer the current one, the save is refused. */
  @IsOptional()
  @IsString({ message: 'previousDescription must be text' })
  previousDescription?: string;

  @IfPresent()
  @IsUUID('4', { message: 'taskTypeId is not valid' })
  taskTypeId?: string;

  @IfPresent()
  @IsUUID('4', { message: 'priorityId is not valid' })
  priorityId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'assigneeUserId is not valid' })
  assigneeUserId?: string | null;

  @IsOptional()
  @IsUUID('4', { message: 'parentTaskId is not valid' })
  parentTaskId?: string | null;

  @IsOptional()
  @IsDateString({}, { message: 'dueDate is not valid' })
  dueDate?: string | null;

  @IsOptional()
  @IsInt({ message: 'estimatedHours must be a whole number' })
  @Min(0, { message: 'estimatedHours must be at least 0' })
  @Max(100000, { message: 'estimatedHours must be at most 100000' })
  estimatedHours?: number | null;
}
