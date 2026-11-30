import { resolveOpenSite, siteOrigin } from '@/lib/site';

const RFS_PATHS = ['/', '/loans', '/apply', '/about', '/contact'];
const TEMPLATE_PATHS = ['/', '/apply'];

export const GET = async (
  _request: Request,
  { params }: { params: Promise<{ host: string }> },
): Promise<Response> => {
  const { host } = await params;
  const site = await resolveOpenSite(host);

  if (!site) {
    return new Response('Not found', { status: 404 });
  }

  const origin = siteOrigin(site, host);
  const urls = (site.template === 'rfs' ? RFS_PATHS : TEMPLATE_PATHS)
    .map((path) => `  <url><loc>${origin}${path === '/' ? '' : path}</loc></url>`)
    .join('\n');

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
};
