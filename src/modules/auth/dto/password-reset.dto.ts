import { PickType } from '@nestjs/swagger';
import { IsEmail, Matches } from 'class-validator';
import { ChangePasswordDto } from './change-password.dto';

export class ForgotPasswordDto {
  @IsEmail({}, { message: 'Email khong hop le' })
  email: string;
}

export class ResetPasswordDto extends PickType(ChangePasswordDto, ['newPassword'] as const) {
  @Matches(/^[a-f0-9]{64}$/, { message: 'Token khong hop le' })
  token: string;
}
