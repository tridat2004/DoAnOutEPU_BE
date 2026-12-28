import { IsNotEmpty, IsUUID } from 'class-validator';

export class AddProjectMemberDto {
  @IsUUID('4', { message: 'userId is not valid' })
  @IsNotEmpty({ message: 'userId is required' })
  userId: string;

  @IsUUID('4', { message: 'roleId is not valid' })
  @IsNotEmpty({ message: 'roleId is required' })
  roleId: string;
}
