import { Module } from '@nestjs/common';
import { StorageService } from '../infrastructure/storage.service';
import { PeopleController } from './people.controller';
import { PeopleService } from './people.service';

/** Member profile pages, profile photos and cover images. */
@Module({
  controllers: [PeopleController],
  providers: [PeopleService, StorageService],
})
export class PeopleModule {}
