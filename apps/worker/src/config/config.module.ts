import { Global, Module } from '@nestjs/common';
import { parseWorkerEnv, type WorkerEnv } from './env';

export const WORKER_CONFIG = Symbol('WORKER_CONFIG');

@Global()
@Module({
  providers: [{ provide: WORKER_CONFIG, useFactory: (): WorkerEnv => parseWorkerEnv() }],
  exports: [WORKER_CONFIG],
})
export class ConfigModule {}
