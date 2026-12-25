import { Trim } from '../../../common/validation/decorators';
import { IsBoolean, Max } from 'class-validator';
import {
  IsInt,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateTaskDto {
  @IsOptional() @IsDateString() startDate?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000) remainingHours?: number | null;
  @IsOptional() @IsBoolean() allowOverload?: boolean;

  @Trim()
  @IsString({ message: 'Title must be text' })
  @IsNotEmpty({ message: 'Title is required' })
  @MaxLength(255, { message: 'Title must be at most 255 characters' })
  title: string;

  @IsOptional()
  @IsString({ message: 'Description must be text' })
  description?: string;

  @IsOptional()
  @IsUUID('4', { message: 'taskTypeId is not valid' })
  taskTypeId?: string;

  @IsUUID('4', { message: 'statusId is not valid' })
  @IsNotEmpty({ message: 'statusId is required' })
  statusId: string;

  @IsOptional()
  @IsUUID('4', { message: 'priorityId is not valid' })
  priorityId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'assigneeUserId is not valid' })
  assigneeUserId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'parentTaskId is not valid' })
  parentTaskId?: string;

  @IsOptional()
  @IsDateString({}, { message: 'dueDate is not valid' })
  dueDate?: string;

  @IsOptional()
  @IsInt({ message: 'estimatedHours must be a whole number' })
  @Min(0, { message: 'estimatedHours must be at least 0' })
  @Max(100000, { message: 'estimatedHours must be at most 100000' })
  estimatedHours?: number;
}
