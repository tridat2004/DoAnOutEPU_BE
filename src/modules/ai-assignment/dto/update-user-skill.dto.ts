import { IsInt, IsOptional, IsString, MaxLength, Min, Max } from 'class-validator';

export class UpdateUserSkillDto {
  @IsOptional()
  @IsString({ message: 'skillName must be text' })
  @MaxLength(100, { message: 'skillName must be at most 100 characters' })
  skillName?: string;

  @IsOptional()
  @IsInt({ message: 'levelScore must be a whole number' })
  @Min(1, { message: 'levelScore must be at least 1' })
  @Max(100, { message: 'levelScore must be at most 100' })
  levelScore?: number;
}
