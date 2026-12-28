import { IsOptional, IsDateString, Matches, IsInt, Min, Max, IsUUID } from 'class-validator';
export class CapacityPreviewDto {
  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) startDate?:
    | string
    | null;
  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) dueDate?:
    | string
    | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000) remainingHours?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000) estimatedHours?: number | null;
  @IsOptional() @IsUUID() assigneeUserId?: string | null;
}
