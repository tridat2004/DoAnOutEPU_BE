import { PickType } from '@nestjs/swagger';
import { IsEmail, Matches } from 'class-validator';
import { ChangePasswordDto } from './change-password.dto';

export class ForgotPasswordDto {
  @IsEmail({}, { message: 'Email is not valid' })
  email: string;
}

export class ResetPasswordDto extends PickType(ChangePasswordDto, ['newPassword'] as const) {
  @Matches(/^[a-f0-9]{64}$/, { message: 'Token is not valid' })
  token: string;
}
