import { INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AppErrors } from './common/exceptions/exception';
import { GlobalExceptionFilter } from './common/exceptions/exception-handler';
import { UuidParamsPipe } from './common/pipes/uuid-params.pipe';
import { WEB_ORIGIN } from './common/web-origin';

export const API_PREFIX = 'api/v1';

/** Everything the HTTP layer needs besides the modules. The end-to-end tests use it too, so they test the real setup. */
export function configureApp(app: INestApplication) {
  app.setGlobalPrefix(API_PREFIX);
  app.use(cookieParser());
  app.useGlobalPipes(
    new UuidParamsPipe(),
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      exceptionFactory: (errors) => AppErrors.common.validation(errors),
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.enableCors({ origin: WEB_ORIGIN, credentials: true });
}
