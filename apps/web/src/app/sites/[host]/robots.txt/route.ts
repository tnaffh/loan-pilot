import { resolveSite, siteOrigin } from '@/lib/site';
import { TenantStatus } from '@loan-pilot/domain';

export const GET = async (
  _request: Request,
  { params }: { params: Promise<{ host: string }> },
): Promise<Response> => {
  const { host } = await params;
  const resolved = await resolveSite(host);
  const open = resolved.kind === 'tenant' && resolved.site.status !== TenantStatus.Suspended;
  const lines =
    resolved.kind === 'platform'
      ? ['User-agent: *', 'Allow: /']
      : open
        ? ['User-agent: *', 'Allow: /', `Sitemap: ${siteOrigin(resolved.site, host)}/sitemap.xml`]
        : ['User-agent: *', 'Disallow: /'];

  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
