import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { loadLocalEnvFile } from './config/env';
import { WorkerModule } from './worker.module';

async function main(): Promise<void> {
  loadLocalEnvFile();
  // No HTTP server: the worker only consumes queues.
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  await app.init();
}

void main();
