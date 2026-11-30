import { BadRequestException, Controller, Get, Header, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { PublicSite, SiteLookup, SiteSignInMethods } from '@loan-pilot/domain';
import { SitesService } from './sites.service';

/**
 * Unauthenticated site descriptions. The web app asks which lender a host
 * belongs to; the sign-in pages ask for one lender's branding by slug. Nothing
 * here is secret: it is what the lender publishes on their own landing page.
 */
@Controller('public')
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  @Get('site')
  lookup(@Query('host') host?: string): Promise<SiteLookup> {
    if (!host) {
      throw new BadRequestException('Pass the request host as ?host=');
    }

    return this.sites.lookup(host);
  }

  /** Which sign-in methods this deployment offers (the staff sign-in page asks). */
  @Get('sign-in-methods')
  signInMethods(): SiteSignInMethods {
    return this.sites.signInMethods();
  }

  @Get('sites/:slug')
  bySlug(@Param('slug') slug: string): Promise<PublicSite> {
    return this.sites.bySlug(slug);
  }

  @Get('sites/:slug/logo')
  @Header('Cache-Control', 'public, max-age=86400')
  async logo(@Param('slug') slug: string, @Res() res: Response): Promise<void> {
    const { bytes, contentType } = await this.sites.logo(slug);

    res.setHeader('Content-Type', contentType);
    // The API sets no CORP header by default; allow the logo on other origins.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(bytes);
  }
}
