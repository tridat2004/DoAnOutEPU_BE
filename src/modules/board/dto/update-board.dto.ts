import { Trim } from '../../../common/validation/decorators';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateBoardDto {
  @Trim()
  @IsString({ message: 'name must be text' })
  @IsNotEmpty({ message: 'name is required' })
  @MaxLength(150, { message: 'name must be at most 150 characters' })
  name!: string;
}
