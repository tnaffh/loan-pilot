import { ImageResponse } from 'next/og';
import { resolveOpenSite } from '@/lib/site';
import { siteCopy } from '@/lib/site-copy';
import { accentOf, readableOn } from '@/lib/theme';

/** Social card for a lender's site: their name and headline on their colour. */
export const GET = async (
  _request: Request,
  { params }: { params: Promise<{ host: string }> },
): Promise<Response> => {
  const { host } = await params;
  const site = await resolveOpenSite(host);

  if (!site) {
    return new Response('Not found', { status: 404 });
  }

  const background = accentOf(site);
  const color = readableOn(background);
  const copy = siteCopy(site);

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 72,
        background,
        color,
      }}
    >
      <div style={{ display: 'flex', fontSize: 36, fontWeight: 700 }}>{site.name}</div>
      <div style={{ display: 'flex', fontSize: 68, fontWeight: 700, lineHeight: 1.1 }}>
        {copy.headline}
      </div>
      <div style={{ display: 'flex', fontSize: 28, opacity: 0.8 }}>
        {copy.licenceLine ?? copy.tagline}
      </div>
    </div>,
    { width: 1200, height: 630, headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
};
