import { Global, Module } from '@nestjs/common';
import { type ApiEnv, parseApiEnv } from './env';

/** Injection token for the validated API configuration. */
export const API_CONFIG = Symbol('API_CONFIG');

@Global()
@Module({
  providers: [{ provide: API_CONFIG, useFactory: (): ApiEnv => parseApiEnv() }],
  exports: [API_CONFIG],
})
export class ConfigModule {}
