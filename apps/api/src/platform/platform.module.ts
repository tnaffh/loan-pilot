import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { PlatformService } from './platform.service';
import { PlatformController } from './platform.controller';

@Module({
  imports: [MailModule],
  providers: [PlatformService],
  controllers: [PlatformController],
})
export class PlatformModule {}
