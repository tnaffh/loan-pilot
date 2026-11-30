import { resolveOpenSite } from '@/lib/site';
import { siteDescription } from '@/lib/site-copy';
import { themeColorOf } from '@/lib/theme';

const RFS_ICONS = [
  { src: '/brand/rfs/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: '/brand/rfs/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  {
    src: '/brand/rfs/icon-maskable-512.png',
    sizes: '512x512',
    type: 'image/png',
    purpose: 'maskable',
  },
];

export const GET = async (
  _request: Request,
  { params }: { params: Promise<{ host: string }> },
): Promise<Response> => {
  const { host } = await params;
  const site = await resolveOpenSite(host);

  if (!site) {
    return new Response('Not found', { status: 404 });
  }

  return Response.json(
    {
      name: site.name,
      short_name: site.short,
      description: siteDescription(site),
      start_url: '/',
      display: 'standalone',
      background_color: site.template === 'fintech' ? '#0b0d1a' : '#ffffff',
      theme_color: themeColorOf(site),
      lang: 'en',
      categories: ['finance'],
      icons:
        site.template === 'rfs'
          ? RFS_ICONS
          : [{ src: '/icon', sizes: '512x512', type: 'image/png', purpose: 'any' }],
    },
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
};
