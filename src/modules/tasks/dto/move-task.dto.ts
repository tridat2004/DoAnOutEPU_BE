import { IsInt, IsUUID, Min } from 'class-validator';

export class MoveTaskDto {
  @IsUUID('4', { message: 'statusId is not valid' })
  statusId: string;

  @IsInt({ message: 'targetIndex must be a whole number' })
  @Min(0, { message: 'targetIndex must be at least 0' })
  targetIndex: number;
}
