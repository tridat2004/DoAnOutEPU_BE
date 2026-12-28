import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { Trim } from '../../common/validation/decorators';

export const MAX_TASK_LABELS = 10;

export class SaveLabelDto {
  @Trim()
  @IsString({ message: 'Name must be text' })
  @IsNotEmpty({ message: 'Name is required' })
  @MaxLength(40, { message: 'Name must be at most 40 characters' })
  name!: string;

  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Color must be a hex color' })
  color!: string;
}

export class SetTaskLabelsDto {
  @IsArray({ message: 'labelIds must be a list' })
  @ArrayMaxSize(MAX_TASK_LABELS, { message: `A task can have at most ${MAX_TASK_LABELS} labels` })
  @ArrayUnique({ message: 'labelIds must not contain duplicates' })
  @IsUUID(undefined, { each: true, message: 'labelIds is not valid' })
  labelIds!: string[];
}
