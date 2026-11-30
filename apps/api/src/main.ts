import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { JWT_DEFAULT_SECRET } from './auth/jwt.strategy';
import { uploadsDir } from './documents/upload.config';
import { SitesService } from './sites/sites.service';

/** Fail fast on insecure production configuration. */
const assertProductionConfig = (): void => {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  const secret = process.env.JWT_SECRET;

  if (!secret || secret === JWT_DEFAULT_SECRET) {
    throw new Error('JWT_SECRET must be set to a strong value in production.');
  }
};

const bootstrap = async (): Promise<void> => {
  assertProductionConfig();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: false });

  // Applications carry an inline signature image (a downscaled PNG data-URL) in
  // their JSON body, which exceeds Nest's ~100 KB default. Raise the limit
  // modestly — the client downscales signatures to well under this.
  app.useBodyParser('json', { limit: '5mb' });

  // Behind nginx: trust its X-Forwarded-For so per-IP throttling sees clients.
  app.set('trust proxy', 1);

  app.setGlobalPrefix('api');

  // Browser origins: the explicit CORS_ORIGINS list, plus every tenant site —
  // the platform root and its subdomains, and domains lenders brought. Those
  // cannot be listed in an env var: a tenant enrolled today has to work today.
  const explicitOrigins = new Set(
    (process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:3001')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  const sites = app.get(SitesService);

  app.enableCors({
    origin: (origin, callback) => {
      // Same-origin and non-browser requests carry no Origin header.
      if (!origin || explicitOrigins.has(origin)) {
        callback(null, true);

        return;
      }

      sites
        .isAllowedOrigin(origin)
        .then((allowed) => callback(null, allowed))
        .catch(() => callback(null, false));
    },
    credentials: true,
    // Let the dashboard read the file name a PDF download was served under.
    exposedHeaders: ['Content-Disposition'],
  });

  // Uploaded documents are served from /uploads (outside the /api prefix).
  app.useStaticAssets(uploadsDir, { prefix: '/uploads' });

  const port = Number(process.env.PORT ?? 4000);

  // Bind all interfaces so the API is reachable inside a container network.
  await app.listen(port, '0.0.0.0');
  Logger.log(`LoanPilot API listening on http://localhost:${port}/api`, 'Bootstrap');
};

void bootstrap();
