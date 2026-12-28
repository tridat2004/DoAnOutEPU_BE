import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { SkillChoiceDto } from '../talent/talent.dto';
export class TaskSkillVersionDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/) contentVersion!: string;
}
export class SuggestTaskSkillsDto extends TaskSkillVersionDto {
  @IsOptional() @IsBoolean() force?: boolean;
}
export class SaveTaskSkillsDto extends TaskSkillVersionDto {
  @IsInt() @Min(0) revision!: number;
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique((s: SkillChoiceDto) => s?.skillId)
  @ValidateNested({ each: true })
  @Type(() => SkillChoiceDto)
  skills!: SkillChoiceDto[];
}
