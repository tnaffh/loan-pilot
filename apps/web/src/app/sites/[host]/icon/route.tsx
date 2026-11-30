import { ImageResponse } from 'next/og';
import { resolveSite } from '@/lib/site';
import { accentOf, readableOn } from '@/lib/theme';

/** A site's icon: the lender's monogram on their colour (LoanPilot's own on the root domain). */
export const GET = async (
  _request: Request,
  { params }: { params: Promise<{ host: string }> },
): Promise<Response> => {
  const { host } = await params;
  const resolved = await resolveSite(host);
  const tenant = resolved.kind === 'tenant' ? resolved.site : null;
  const background = tenant ? accentOf(tenant) : '#25397a';
  const label = tenant ? tenant.short.slice(0, 3) : 'LP';

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background,
        color: readableOn(background),
        fontSize: label.length > 2 ? 190 : 240,
        fontWeight: 700,
        borderRadius: 96,
      }}
    >
      {label}
    </div>,
    { width: 512, height: 512, headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
};
