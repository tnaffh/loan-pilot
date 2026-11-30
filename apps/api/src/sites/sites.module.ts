import { Global, Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module';
import { SitesService } from './sites.service';
import { SitesController } from './sites.controller';
import { SiteSettingsController } from './site-settings.controller';

/** Global: tenant site URLs are needed by auth, settings and the platform module. */
@Global()
@Module({
  imports: [DocumentsModule],
  providers: [SitesService],
  controllers: [SitesController, SiteSettingsController],
  exports: [SitesService],
})
export class SitesModule {}
