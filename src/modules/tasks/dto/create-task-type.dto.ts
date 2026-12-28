import { Trim } from '../../../common/validation/decorators';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class CreateTaskTypeDto {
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
}
