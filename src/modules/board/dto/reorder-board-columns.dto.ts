import { ArrayMinSize, ArrayUnique, IsArray, IsUUID } from 'class-validator';

export class ReorderBoardColumnsDto {
  @IsArray({ message: 'columnIds must be a list' })
  @ArrayMinSize(1, { message: 'columnIds is required' })
  @ArrayUnique({ message: 'columnIds must not contain duplicates' })
  @IsUUID('4', { each: true, message: 'columnIds is not valid' })
  columnIds!: string[];
}
