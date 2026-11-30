import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { updateSiteSchema, type SessionUser, type UpdateSiteInput } from '@loan-pilot/domain';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { requireTenantId } from '../common/tenant';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import { SitesService, type SiteSettings } from './sites.service';

/** Settings → Website: the lender's landing-page template and copy. */
@Controller('settings/site')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SiteSettingsController {
  constructor(private readonly sites: SitesService) {}

  @Get()
  @RequirePermissions('settings:read')
  get(@CurrentUser() user: SessionUser): Promise<SiteSettings> {
    return this.sites.settings(requireTenantId(user));
  }

  @Patch()
  @RequirePermissions('settings:write')
  update(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(updateSiteSchema)) body: UpdateSiteInput,
  ): Promise<SiteSettings> {
    return this.sites.updateSettings(requireTenantId(user), body);
  }
}
