import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@nearfeeds/constants';
import { SystemProcessor, SystemScheduler } from './system.processor';

@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.SYSTEM })],
  providers: [SystemProcessor, SystemScheduler],
})
export class SystemModule {}
