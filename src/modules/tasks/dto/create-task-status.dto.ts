import { Trim } from '../../../common/validation/decorators';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateTaskStatusDto {
  @IsString({ message: 'code must be text' })
  @IsNotEmpty({ message: 'code is required' })
  @MaxLength(50, { message: 'code must be at most 50 characters' })
  @Matches(/^[a-z0-9_]+$/, {
    message: 'code may only contain lowercase letters, numbers and underscores',
  })
  code: string;

  @Trim()
  @IsString({ message: 'name must be text' })
  @IsNotEmpty({ message: 'name is required' })
  @MaxLength(100, { message: 'name must be at most 100 characters' })
  name: string;

  @IsOptional()
  @IsString({ message: 'color must be text' })
  @MaxLength(30, { message: 'color must be at most 30 characters' })
  color?: string;

  @IsInt({ message: 'position must be a whole number' })
  @Min(0, { message: 'position must be at least 0' })
  position: number;
}