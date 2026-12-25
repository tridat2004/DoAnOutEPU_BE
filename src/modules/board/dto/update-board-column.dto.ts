import { IfPresent, Trim } from '../../../common/validation/decorators';
import {
  IsHexColor,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateBoardColumnDto {
  @IfPresent()
  @Trim()
  @IsString({ message: 'name must be text' })
  @IsNotEmpty({ message: 'name is required' })
  @MaxLength(100, { message: 'name must be at most 100 characters' })
  name?: string;

  @IfPresent()
  @IsHexColor({ message: 'color must be a hex color' })
  color?: string;

  @IsOptional()
  @IsInt({ message: 'wipLimit must be a whole number' })
  @Min(1, { message: 'wipLimit must be greater than 0' })
  @Max(10000, { message: 'wipLimit must be at most 10000' })
  wipLimit?: number | null;
}
