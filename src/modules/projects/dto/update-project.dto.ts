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
  @IsDateOnly('startDate khong hop le')
  startDate?: string | null;

  @IsOptional()
  @IsDateOnly('endDate khong hop le')
  endDate?: string | null;

  @IfPresent()
  @IsEnum(ProjectStatus, { message: 'status khong hop le' })
  status?: ProjectStatus;
}
