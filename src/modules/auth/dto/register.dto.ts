import { Trim } from '../../../common/validation/decorators';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({
    description: 'Email of the new account.',
    example: 'admin@example.com',
    format: 'email',
  })
  @IsEmail({}, { message: 'Email is not valid' })
  email: string;

  @ApiProperty({
    description: 'Display name of the user.',
    example: 'Nguyen Van A',
    maxLength: 150,
  })
  @Trim()
  @IsString({ message: 'Full name must be text' })
  @IsNotEmpty({ message: 'Full name is required' })
  @MaxLength(150, { message: 'Full name must be at most 150 characters' })
  fullName: string;

  @ApiProperty({
    description: 'Unique username: letters, numbers, dots and underscores only.',
    example: 'nguyenvana',
    minLength: 3,
    maxLength: 100,
    pattern: '^[a-zA-Z0-9._]+$',
  })
  @IsString({ message: 'Username must be text' })
  @IsNotEmpty({ message: 'Username is required' })
  @MinLength(3, { message: 'Username must be at least 3 characters' })
  @MaxLength(100, { message: 'Username must be at most 100 characters' })
  @Matches(/^[a-zA-Z0-9._]+$/, {
    message: 'Username may only contain letters, numbers, dots and underscores',
  })
  userName: string;

  @ApiProperty({
    description: 'Password with an uppercase letter, a lowercase letter, a number and a special character.',
    example: 'Secret123!',
    minLength: 8,
    writeOnly: true,
    pattern: '^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^A-Za-z\\d]).+$',
  })
  @IsString({ message: 'Password must be text' })
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  // bcrypt ignores everything after 72 bytes.
  @MaxLength(72, { message: 'Password must be at most 72 characters' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/, {
    message: 'Password must include an uppercase letter, a lowercase letter, a number and a special character',
  })
  password: string;
}
