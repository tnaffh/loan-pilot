import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  UserRole,
  createApplicationSchema,
  fromCents,
  updateApplicationStatusSchema,
  type CreateApplicationInput,
  type SessionUser,
  type UpdateApplicationStatusInput,
} from '@loan-pilot/domain';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { requireTenantId } from '../common/tenant';
import { TenantsService } from '../tenants/tenants.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import {
  ApplicationsService,
  type ApplicationDecision,
  type ApplicationDetail,
  type ApplicationWithReferences,
  type BorrowerApplicationView,
  type PricingConfig,
} from './applications.service';

interface ApplicationResultDto {
  id: string;
  status: string;
  affordability: string;
  affordabilityRatio: number;
  quotedTotal: number;
  quotedInstalment: number;
  submittedAt: string;
}

@Controller('applications')
export class ApplicationsController {
  constructor(
    private readonly applications: ApplicationsService,
    private readonly tenants: TenantsService,
  ) {}

  /**
   * A client applies from their portal or the mobile app. Applying needs an
   * account (ADR 0012): the lender is the session's, never a header, and the
   * application belongs to the login that made it.
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.Borrower)
  async create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createApplicationSchema)) body: CreateApplicationInput,
  ): Promise<ApplicationResultDto> {
    await this.tenants.assertActive(requireTenantId(user));
    const application = await this.applications.create(requireTenantId(user), body, user.id);

    // Submitted: the saved draft has done its job.
    await this.applications.discardDraft(user.id);

    return {
      id: application.id,
      status: application.status,
      affordability: application.affordability,
      affordabilityRatio: application.affordabilityRatio,
      quotedTotal: fromCents(application.quotedTotal),
      quotedInstalment: fromCents(application.quotedInstalment),
      submittedAt: application.submittedAt.toISOString(),
    };
  }

  /** Loan-officer-captured application — the tenant comes from the session. */
  @Post('internal')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('applications:write')
  async createInternal(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(createApplicationSchema)) body: CreateApplicationInput,
  ): Promise<ApplicationResultDto> {
    const application = await this.applications.create(requireTenantId(user), body);

    return {
      id: application.id,
      status: application.status,
      affordability: application.affordability,
      affordabilityRatio: application.affordabilityRatio,
      quotedTotal: fromCents(application.quotedTotal),
      quotedInstalment: fromCents(application.quotedInstalment),
      submittedAt: application.submittedAt.toISOString(),
    };
  }

  /** Public pricing config — active rate per loan type + fee settings. Tenant from x-tenant. */
  @Get('pricing')
  async pricing(@Headers('x-tenant') tenantSlug?: string): Promise<PricingConfig> {
    const tenant = await this.tenants.resolveForPublicRequest(tenantSlug);

    return this.applications.pricingConfig(tenant.id);
  }

  /** The signed-in borrower's own applications (mobile app). */
  @Get('mine')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.Borrower)
  mine(@CurrentUser() user: SessionUser): Promise<BorrowerApplicationView[]> {
    return this.applications.findForBorrowerUser(requireTenantId(user), user.id);
  }

  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('applications:read')
  list(@CurrentUser() user: SessionUser): Promise<ApplicationWithReferences[]> {
    return this.applications.findAllForTenant(requireTenantId(user));
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('applications:read')
  detail(@CurrentUser() user: SessionUser, @Param('id') id: string): Promise<ApplicationDetail> {
    return this.applications.findOneForTenant(requireTenantId(user), id);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('applications:decide')
  updateStatus(
    @CurrentUser() user: SessionUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateApplicationStatusSchema)) body: UpdateApplicationStatusInput,
  ): Promise<ApplicationDecision> {
    return this.applications.updateStatus(requireTenantId(user), id, body);
  }
}
