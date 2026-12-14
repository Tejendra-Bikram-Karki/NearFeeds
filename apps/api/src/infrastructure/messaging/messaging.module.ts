import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { StorageService } from '../storage.service';
import { SmsService } from './sms.service';

@Global()
@Module({
  providers: [MailService, SmsService, StorageService],
  exports: [MailService, SmsService, StorageService],
})
/** Outbound integrations: email, SMS and object storage. */
export class MessagingModule {}
