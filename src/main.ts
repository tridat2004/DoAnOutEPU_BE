import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { API_PREFIX, configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  // The docs list every route without signing in, so they stay off in production.
  if (process.env.NODE_ENV !== 'production') setupDocs(app);

  await app.listen(process.env.PORT || 3000);
}
void bootstrap();

function setupDocs(app: INestApplication) {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Task Core Service API')
    .setDescription('OpenAPI documentation for the Task Core Service.')
    .setVersion('1.0.0')
    .addCookieAuth(
      'access_token',
      {
        type: 'apiKey',
        in: 'cookie',
        description: 'Access token cookie returned after a successful login.',
      },
      'access_token',
    )
    .build();

  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);

  SwaggerModule.setup(`${API_PREFIX}/docs`, app, swaggerDocument, {
    customSiteTitle: 'Task Core Service Docs',
    swaggerOptions: {
      persistAuthorization: true,
    },
  });
}
