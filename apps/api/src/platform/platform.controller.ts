import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  UserRole,
  createTenantSchema,
  updateTenantSchema,
  type CreateTenantInput,
  type SessionUser,
  type TenantRow,
  type UpdateTenantInput,
} from '@loan-pilot/domain';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import { PlatformService, type TenantCreated } from './platform.service';

/** Platform operators only: every route here crosses tenant boundaries. */
@Controller('platform')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.Platform)
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  /** What a new lender's site address will look like (`{slug}` is the placeholder). */
  @Get('config')
  config(): { siteUrlPattern: string } {
    return this.platform.siteConfig();
  }

  @Get('tenants')
  tenants(): Promise<TenantRow[]> {
    return this.platform.listTenants();
  }

  @Post('tenants')
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createTenantSchema)) body: CreateTenantInput,
  ): Promise<TenantCreated> {
    return this.platform.createTenant(user, body);
  }

  @Patch('tenants/:id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateTenantSchema)) body: UpdateTenantInput,
  ): Promise<TenantRow> {
    return this.platform.updateTenant(id, body);
  }

  @Post('tenants/:id/resend-invite')
  @HttpCode(HttpStatus.OK)
  resendInvite(@Param('id') id: string): Promise<{ acceptUrl: string }> {
    return this.platform.resendAdminInvite(id);
  }
}
