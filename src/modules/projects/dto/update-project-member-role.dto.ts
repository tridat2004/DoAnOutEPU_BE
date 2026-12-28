import { IsNotEmpty, IsUUID } from 'class-validator';

export class UpdateProjectMemberRoleDto {
  @IsUUID('4', { message: 'roleId is not valid' })
  @IsNotEmpty({ message: 'roleId is required' })
  roleId: string;
}
