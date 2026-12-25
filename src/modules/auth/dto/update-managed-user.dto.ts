import { IfPresent, Trim } from '../../../common/validation/decorators';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateManagedUserDto {
  @IfPresent()
  @IsEmail({}, { message: 'Email is not valid' })
  email?: string;

  @IfPresent()
  @Trim()
  @IsString({ message: 'Full name must be text' })
  @IsNotEmpty({ message: 'Full name is required' })
  @MaxLength(150, { message: 'Full name must be at most 150 characters' })
  fullName?: string;

  @IfPresent()
  @IsString({ message: 'Username must be text' })
  @MinLength(3, { message: 'Username must be at least 3 characters' })
  @MaxLength(100, { message: 'Username must be at most 100 characters' })
  @Matches(/^[a-zA-Z0-9._]+$/, {
    message: 'Username may only contain letters, numbers, dots and underscores',
  })
  userName?: string;
}
