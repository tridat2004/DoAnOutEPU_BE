import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ListUsersDto {
  @IsOptional()
  @IsString({ message: 'keyword must be text' })
  @MaxLength(255, { message: 'keyword must be at most 255 characters' })
  keyword?: string;

  @IsOptional()
  @Transform(({ value }) => Number(value ?? 20))
  @IsInt({ message: 'limit must be a whole number' })
  @Min(1, { message: 'limit must be at least 1' })
  @Max(100, { message: 'limit must be at most 100' })
  limit?: number = 20;

  @IsOptional()
  @Transform(({ value }) => Number(value ?? 1))
  @IsInt({ message: 'page must be a whole number' })
  @Min(1, { message: 'page must be at least 1' })
  page?: number = 1;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined) return undefined;
    return value === 'true';
  })
  @IsBoolean({ message: 'onlyActive must be true or false' })
  onlyActive?: boolean = true;

  @IsOptional()
  @IsUUID('4', { message: 'excludeProjectId is not valid' })
  excludeProjectId?: string;
}
