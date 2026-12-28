import { IsBoolean, IsIn } from 'class-validator';
import { NotificationType } from '../constants/notification-type.constant';

export class SaveNotificationPreferenceDto {
  @IsIn(Object.values(NotificationType), { message: 'type is not valid' })
  type!: string;

  @IsBoolean({ message: 'inApp must be true or false' })
  inApp!: boolean;

  @IsBoolean({ message: 'email must be true or false' })
  email!: boolean;
}
