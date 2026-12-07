import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  UserRole,
  applicationDraftSchema,
  claimRequestSchema,
  claimVerifySchema,
  clientProfileSchema,
  type ApplicationDraftInput,
  type ApplicationDraftView,
  type ClaimRequestInput,
  type ClaimVerifyInput,
  type ClientProfileInput,
  type PortalMe,
  type SessionUser,
} from '@loan-pilot/domain';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import type { LoginResponse } from '../auth/auth.service';
import { PortalService } from './portal.service';

/** The signed-in client's own details and account joining. Clients only. */
@Controller('portal')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.Borrower)
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Get('me')
  me(@CurrentUser() user: SessionUser): Promise<PortalMe> {
    return this.portal.me(user);
  }

  @Put('profile')
  saveProfile(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(clientProfileSchema)) body: ClientProfileInput,
  ): Promise<PortalMe> {
    return this.portal.saveProfile(user, body);
  }

  // Throttled: each request emails or texts someone else's contact.
  @Post('claim/request')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 10 * 60 * 1000 } })
  async requestClaim(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(claimRequestSchema)) body: ClaimRequestInput,
  ): Promise<void> {
    await this.portal.requestClaim(user, body);
  }

  @Post('claim/verify')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 10 * 60 * 1000 } })
  verifyClaim(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(claimVerifySchema)) body: ClaimVerifyInput,
  ): Promise<LoginResponse> {
    return this.portal.verifyClaim(user, body);
  }

  /** The client's unfinished application, or null. */
  @Get('draft')
  draft(@CurrentUser() user: SessionUser): Promise<ApplicationDraftView | null> {
    return this.portal.draft(user);
  }

  @Put('draft')
  saveDraft(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(applicationDraftSchema)) body: ApplicationDraftInput,
  ): Promise<ApplicationDraftView> {
    return this.portal.saveDraft(user, body);
  }

  @Delete('draft')
  @HttpCode(HttpStatus.NO_CONTENT)
  async discardDraft(@CurrentUser() user: SessionUser): Promise<void> {
    await this.portal.discardDraft(user);
  }
}
