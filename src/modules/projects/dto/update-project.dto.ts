import { IsOptional, IsString, MaxLength, IsNotEmpty, IsEnum } from 'class-validator';
import { IfPresent, IsDateOnly, Trim } from '../../../common/validation/decorators';
import { ProjectStatus } from '../constants/project-status.constant';

export class UpdateProjectDto {
  @IfPresent()
  @Trim()
  @IsString({ message: 'Name must be a string' })
  @IsNotEmpty({ message: 'Name is required' })
  @MaxLength(150, { message: 'Name must not exceed 150 characters' })
  name?: string;

  @IfPresent()
  @IsString({ message: 'Description must be a string' })
  @MaxLength(1000, { message: 'Description must not exceed 1000 characters' })
  description?: string;

  @IsOptional()
  @IsDateOnly('startDate is not valid')
  startDate?: string | null;

  @IsOptional()
  @IsDateOnly('endDate is not valid')
  endDate?: string | null;

  @IfPresent()
  @IsEnum(ProjectStatus, { message: 'status is not valid' })
  status?: ProjectStatus;
}
