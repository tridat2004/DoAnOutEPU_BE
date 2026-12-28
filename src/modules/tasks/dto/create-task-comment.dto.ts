import { Trim } from '../../../common/validation/decorators';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateTaskCommentDto {
  @Trim()
  @IsString({ message: 'Comment must be text' })
  @IsNotEmpty({ message: 'Comment is required' })
  @MaxLength(3000, { message: 'Comment must be at most 3000 characters' })
  content: string;
}
