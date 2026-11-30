# 0004. Self-hosted Docker Compose, images built in CI, secrets in Secret Manager

**Status:** Accepted (September 2026). Replaces the earlier Cloud Run + Cloud SQL deployment
described in `docs/DEPLOYMENT-GCP.md`.

## Context

LoanPilot first ran on Google Cloud Run with Cloud SQL and GCS. It was moved to a
DigitalOcean droplet (The-Moon, shared with other products) behind Plesk-managed nginx.
The droplet is a shared production host with no spare build capacity, and Cloud Run's
one-click revision rollback had to be replaced with something as quick.

## Decision

- Three containers (`api`, `web`, `dashboard`) run under Docker Compose, each bound to
  `127.0.0.1` and fronted by Plesk nginx, which owns TLS.
- Images are built by GitHub Actions and pushed to GHCR tagged with the commit SHA. Nothing
  is built on the server and the server holds no git checkout. Rollback is changing
  `IMAGE_TAG` and running `docker compose up -d`.
- PostgreSQL is the host's own instance, reached over its Unix socket; documents live in
  DigitalOcean Spaces behind short-lived presigned URLs.
- GCP Secret Manager remains the secret store. CI reads it through Workload Identity
  Federation and writes the production `.env` on every deploy.
- Deploys happen only after CI passes on `main`, and only for the current tip.

## Consequences

- No toolchain or build cache on a shared host; an image is immutable and identified by a
  commit.
- An image rollback does not undo a migration, so migrations must stay backward-compatible
  for one release and every deploy takes a database dump first.
- `NEXT_PUBLIC_*` values are baked into the web and dashboard images at build time; changing
  one means a rebuild.
- The database backup is a nightly and pre-deploy `pg_dump` mirrored to Spaces. It is the
  only backup: droplet snapshots are not a substitute.

`deploy/README.md` is the runbook; `docs/INFRASTRUCTURE.md` is the map.
