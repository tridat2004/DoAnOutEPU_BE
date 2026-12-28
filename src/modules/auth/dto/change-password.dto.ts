import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString({ message: 'currentPassword must be text' })
  @MaxLength(200, { message: 'currentPassword qua dai' })
  currentPassword: string;

  @IsString({ message: 'newPassword must be text' })
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  // bcrypt ignores everything after 72 bytes.
  @MaxLength(72, { message: 'Password must be at most 72 characters' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/, {
    message:
      'Password must include an uppercase letter, a lowercase letter, a number and a special character',
  })
  newPassword: string;
}
