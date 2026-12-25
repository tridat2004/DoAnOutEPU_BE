import { IsDateOnly } from '../../../common/validation/decorators';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ListProjectTasksDto {
  @IsOptional()
  @IsUUID('4', { message: 'statusId is not valid' })
  statusId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'priorityId is not valid' })
  priorityId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'assigneeUserId is not valid' })
  assigneeUserId?: string;

  @IsOptional()
  @IsString({ message: 'keyword must be text' })
  @MaxLength(255, { message: 'keyword must be at most 255 characters' })
  keyword?: string;

  @IsOptional()
  @IsDateOnly('dueFrom is not valid')
  dueFrom?: string;

  @IsOptional()
  @IsDateOnly('dueTo is not valid')
  dueTo?: string;

  @IsOptional()
  @IsIn(['mine', 'due_soon', 'overdue'], { message: 'quickFilter is not valid' })
  quickFilter?: 'mine' | 'due_soon' | 'overdue';

  @IsOptional()
  @Transform(({ value }) => Number(value ?? 1))
  @IsInt({ message: 'page must be a whole number' })
  @Min(1, { message: 'page must be at least 1' })
  page?: number = 1;

  @IsOptional()
  @Transform(({ value }) => Number(value ?? 10))
  @IsInt({ message: 'limit must be a whole number' })
  @Min(1, { message: 'limit must be at least 1' })
  @Max(100, { message: 'limit must be at most 100' })
  limit?: number = 10;
}
