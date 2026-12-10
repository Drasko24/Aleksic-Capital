# Produkcija: Next.js `output: 'standalone'` (samo praćeni fajlovi, bez devDependencies). Obrazac: SE Dockerfile.
# Verzije pinovane kao u SE; podizanje = izmjena ovdje + build + tests/deploy/image-check.sh.
# Server je linux/amd64: CI builda sa `--platform linux/amd64` (.github/workflows).
FROM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Domen je potreban u build-u: NEXT_PUBLIC_SITE_URL se ugrađuje u canonical, sitemap i JSON-LD (src/config/agency.ts).
# Isti image služi beta i apex; noindex za beta postavlja edge (X-Robots-Tag), ne build.
ARG SITE_DOMAIN=aleksiccapital.me
ENV NEXT_PUBLIC_SITE_URL=https://${SITE_DOMAIN} \
    SITE_INDEXABLE=true \
    NEXT_OUTPUT_STANDALONE=1 \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build
# migrate, create-owner i uvoz stanova u čist JS (bez tsx/esbuild/drizzle-kit u image-u).
RUN node scripts/bundle-ops.mjs build-ops && rm -rf build-ops/.stubs
RUN test -f .next/standalone/server.js

# Posljednja faza = podrazumijevani image (app, migrate i import koriste isti).
FROM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 UPLOADS_DIR=/app/uploads NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/build-ops/migrate.mjs /app/build-ops/create-owner.mjs /app/build-ops/import-stanovi.mjs ./scripts/
# Uploads je bind mount (deploy/compose.yml); .next/cache je tmpfs (restart briše Data Cache). Oba pripadaju korisniku node.
RUN mkdir -p /app/uploads /app/.next/cache && chown node:node /app/uploads /app/.next/cache
# npm/npx/corepack/yarn iz base image-a nijesu potrebni u runtime-u (CMD je node); nose svoje kopije
# paketa sa CVE koje ne kontrolišemo kroz package-lock.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /opt/yarn-v1.22.22 /usr/local/bin/yarn /usr/local/bin/yarnpkg
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=15s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/health || exit 1
# Labele postavlja CI (infra: site-contract.md); na kraju, da ne kvare keš slojeva. site-deploy
# odbija image čiji revision nije traženi SHA ili čiji bundle-sha256 nije hash bundle-a na serveru.
ARG REVISION=dev BUNDLE_SHA256=dev SOURCE=https://github.com/Drasko24/Aleksic-Capital
LABEL org.opencontainers.image.revision=$REVISION \
      org.opencontainers.image.source=$SOURCE \
      deploy.bundle-sha256=$BUNDLE_SHA256
CMD ["node", "server.js"]
