import { Type, Transform } from 'class-transformer';
import { IfPresent } from '../../common/validation/decorators';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_NEW_SKILLS } from './skill-catalog.policy';
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export class SkillChoiceDto {
  @IsUUID() skillId!: string;
  @IsInt() @Min(1) @Max(5) level!: number;
}
export class SaveProfileDto {
  @Transform(trim) @IsString() @Length(1, 150) fullName!: string;
  @IsString() @MaxLength(2000) bio!: string;
  @IsInt() @Min(0) @Max(168) availabilityHours!: number;
  @IsInt() @Min(0) version!: number;
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique((s: SkillChoiceDto) => s.skillId)
  @ValidateNested({ each: true })
  @Type(() => SkillChoiceDto)
  skills!: SkillChoiceDto[];
}
export class NewSkillDto {
  @Transform(trim) @IsString() @Length(1, 100) name!: string;
  @Transform(trim) @IsString() @Length(1, 60) category!: string;
}
export class PendingSkillDto {
  @Transform(trim) @IsString() @Length(1, 100) name!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) category?: string;
}
export class PendingSkillsDto {
  @IsArray()
  @ArrayMaxSize(MAX_NEW_SKILLS)
  @ValidateNested({ each: true })
  @Type(() => PendingSkillDto)
  skills!: PendingSkillDto[];
}
export class AdminSkillQueryDto {
  @IsOptional() @IsIn(['pending', 'approved', 'all']) status?: 'pending' | 'approved' | 'all';
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) keyword?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}
export class UpdateSkillDto {
  @IfPresent() @Transform(trim) @IsString() @Length(1, 100) name?: string;
  @IfPresent() @Transform(trim) @IsString() @MaxLength(60) category?: string;
  @IfPresent() @IsIn(['approved', 'pending']) status?: 'approved' | 'pending';
}
export class MergeSkillDto {
  @IsUUID() targetId!: string;
}
export class InviteDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  email!: string;
  @IsUUID() roleId!: string;
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique((s: SkillChoiceDto) => s.skillId)
  @ValidateNested({ each: true })
  @Type(() => SkillChoiceDto)
  skills!: SkillChoiceDto[];
}
export class TokenDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/) token!: string;
}
export class AcceptInviteDto extends TokenDto {
  @Transform(trim) @IsString() @Length(1, 150) fullName!: string;
  @Transform(trim) @IsString() @Length(3, 100) @Matches(/^[a-zA-Z0-9._]+$/) username!: string;
  @IsString()
  @Length(8, 72)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/)
  password!: string;
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique((s: SkillChoiceDto) => s.skillId)
  @ValidateNested({ each: true })
  @Type(() => SkillChoiceDto)
  skills!: SkillChoiceDto[];
}
export class CvTextDto {
  @Transform(trim) @IsString() @Length(20, 12000) text!: string;
}
export class CandidateSearchDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(150) keyword?: string;
}
