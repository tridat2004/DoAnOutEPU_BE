import { IsEnum } from 'class-validator';
import { SystemRole } from '../constants/system-role.constant';

export class UpdateManagedUserRoleDto {
  @IsEnum(SystemRole, { message: 'systemRole is not valid' })
  systemRole: SystemRole;
}
