import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { loadLocalEnvFile } from './config/env';

async function main(): Promise<void> {
  loadLocalEnvFile();
  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
  const config = configureApp(app);
  await app.listen(config.API_PORT);
}

void main();
