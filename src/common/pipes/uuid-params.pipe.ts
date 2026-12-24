import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { AppErrors } from '../exceptions/exception';

/** Every route parameter named `...Id` is a UUID. Anything else is a bad request, not a database error. */
@Injectable()
export class UuidParamsPipe implements PipeTransform {
  transform(value: unknown, { type, data }: ArgumentMetadata) {
    if (type === 'param' && data?.endsWith('Id') && !isUUID(value))
      throw AppErrors.common.validationMessages([`${data} khong hop le`]);
    return value;
  }
}
