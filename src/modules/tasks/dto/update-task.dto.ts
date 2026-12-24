import { IfPresent, Trim } from '../../../common/validation/decorators';
import { IsBoolean, Max } from 'class-validator';
import { IsInt, IsDateString, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

export class UpdateTaskDto {
  @IsOptional() @IsDateString() startDate?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000) remainingHours?: number | null;
  @IsOptional() @IsBoolean() allowOverload?: boolean;

  @IfPresent()
  @Trim()
  @IsString({ message: 'Tieu de task phai la chuoi' })
  @MaxLength(255, { message: 'Tieu de task toi da 255 ky tu' })
  title?: string;

  @IsOptional()
  @IsString({ message: 'Mo ta phai la chuoi' })
  description?: string;

  @IfPresent()
  @IsUUID('4', { message: 'taskTypeId khong hop le' })
  taskTypeId?: string;

  @IfPresent()
  @IsUUID('4', { message: 'priorityId khong hop le' })
  priorityId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'assigneeUserId khong hop le' })
  assigneeUserId?: string | null;

  @IsOptional()
  @IsUUID('4', { message: 'parentTaskId khong hop le' })
  parentTaskId?: string | null;

  @IsOptional()
  @IsDateString({}, { message: 'dueDate khong hop le' })
  dueDate?: string | null;

  @IsOptional()
  @IsInt({ message: 'estimatedHours phai la so nguyen' })
  @Min(0, { message: 'estimatedHours phai lon hon hoac bang 0' })
  @Max(100000, { message: 'estimatedHours toi da 100000' })
  estimatedHours?: number | null;
}
