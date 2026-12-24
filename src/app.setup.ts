import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { Express } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppErrors } from './common/exceptions/exception';
import { GlobalExceptionFilter } from './common/exceptions/exception-handler';
import { UuidParamsPipe } from './common/pipes/uuid-params.pipe';
import { WEB_ORIGIN } from './common/web-origin';

export const API_PREFIX = 'api/v1';

/** Everything the HTTP layer needs besides the modules. The end-to-end tests use it too, so they test the real setup. */
export function configureApp(app: INestApplication) {
  app.setGlobalPrefix(API_PREFIX);
  // Behind a reverse proxy every request seems to come from the proxy; limits by address need the real one.
  const proxies = Number(process.env.TRUST_PROXY_HOPS);
  if (proxies) (app.getHttpAdapter().getInstance() as Express).set('trust proxy', proxies);
  app.use(
    helmet({
      // The web app runs on another port or subdomain of the same site.
      crossOriginResourcePolicy: { policy: 'same-site' },
      // Would turn the API docs' own http requests into https on a server without TLS.
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
    }),
  );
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
