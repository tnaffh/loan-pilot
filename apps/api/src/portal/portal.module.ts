import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PortalService } from './portal.service';
import { PortalController } from './portal.controller';

@Module({
  imports: [AuthModule],
  providers: [PortalService],
  controllers: [PortalController],
})
export class PortalModule {}
