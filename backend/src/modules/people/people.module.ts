import { Module } from '@nestjs/common';
import { PeopleController } from './people.controller';
import { PeopleService } from './people.service';
import { VendorRatesController } from './vendor-rates.controller';

@Module({
  controllers: [PeopleController, VendorRatesController],
  providers: [PeopleService],
  exports: [PeopleService],
})
export class PeopleModule {}
