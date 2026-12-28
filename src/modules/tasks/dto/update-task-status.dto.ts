import { IsNotEmpty, IsUUID } from 'class-validator';

export class UpdateTaskStatusDto {
  @IsUUID('4', { message: 'statusId is not valid' })
  @IsNotEmpty({ message: 'statusId is required' })
  statusId: string;
}
