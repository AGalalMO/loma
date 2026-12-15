import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { env } from './config/env.js';

async function bootstrap() {
  const config = env(); // fail fast, naming every bad variable
  const app = configureApp(await NestFactory.create<NestExpressApplication>(AppModule), config);
  app.enableShutdownHooks();
  await app.listen(config.PORT);
}
await bootstrap();
