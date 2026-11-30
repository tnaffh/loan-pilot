import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Pin the workspace root so Next does not pick up unrelated lockfiles elsewhere.
const monorepoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const nextConfig: NextConfig = {
  // Self-contained server bundle for Docker images.
  output: 'standalone',
  outputFileTracingRoot: monorepoRoot,
  turbopack: {
    root: monorepoRoot,
  },
  /**
   * One deployment serves every lender's site, and the request host decides
   * which: every path is rewritten to `/sites/<host>/…`, where the pages look
   * the host up with the API.
   *
   * These are `afterFiles` rewrites: Next's own assets and the files in
   * /public are served first, and everything else — including a request that
   * names `/sites/…` itself — is rewritten. So `/sites/other-host` asked for on
   * one host becomes `/sites/<this host>/sites/other-host`, which does not
   * exist, and one host can never read another's site.
   *
   * This is a config rewrite rather than a `proxy.ts` on purpose. A proxy
   * rewrite must be an absolute URL, and a self-hosted server only treats it as
   * internal when its origin equals the server's own bind address — behind
   * nginx (other host, other scheme) it is taken for an external URL and
   * fetched over HTTP from itself, forever. A config rewrite is always internal.
   *
   * `has: host` matches the Host header lower-cased and without its port, which
   * is what nginx forwards (`proxy_set_header Host $host`).
   */
  rewrites: async () => {
    const host = { type: 'host' as const, value: '(?<host>[a-z0-9][a-z0-9.-]*)' };

    return {
      beforeFiles: [],
      afterFiles: [
        // Browsers ask for /favicon.ico unprompted; serve the site's own icon.
        { source: '/favicon.ico', has: [host], destination: '/sites/:host/icon' },
        { source: '/:path*', has: [host], destination: '/sites/:host/:path*' },
      ],
      fallback: [],
    };
  },
};

export default nextConfig;
