import { Transform } from 'class-transformer';
import { applyDecorators } from '@nestjs/common';
import { IsDateString, Matches, ValidateIf } from 'class-validator';

/** Trims text before it is validated, so "   " counts as empty. */
export const Trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** The field may be left out, but not sent as null. `@IsOptional()` lets null through unchecked. */
export const IfPresent = () => ValidateIf((_, value) => value !== undefined);

/** A real calendar date written as YYYY-MM-DD. */
export const IsDateOnly = (message: string) =>
  applyDecorators(
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message }),
    IsDateString({ strict: true }, { message }),
  );
