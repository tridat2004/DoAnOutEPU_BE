import { IsBoolean } from 'class-validator';

export class UpdateManagedUserStatusDto {
  @IsBoolean({ message: 'isActive must be true or false' })
  isActive: boolean;
}
