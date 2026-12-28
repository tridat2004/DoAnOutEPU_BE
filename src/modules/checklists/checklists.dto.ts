import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { IfPresent, Trim } from '../../common/validation/decorators';

export class CreateChecklistItemDto {
  @Trim()
  @IsString({ message: 'Title must be text' })
  @IsNotEmpty({ message: 'Title is required' })
  @MaxLength(255, { message: 'Title must be at most 255 characters' })
  title!: string;
}

export class UpdateChecklistItemDto {
  @IfPresent()
  @Trim()
  @IsString({ message: 'Title must be text' })
  @IsNotEmpty({ message: 'Title is required' })
  @MaxLength(255, { message: 'Title must be at most 255 characters' })
  title?: string;

  @IfPresent()
  @IsBoolean({ message: 'isDone must be true or false' })
  isDone?: boolean;
}
