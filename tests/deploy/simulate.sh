#!/usr/bin/env bash
# Lokalna produkcijska simulacija (obrazac: SE tests/deploy/simulate.sh): pravi deploy/compose.yml iz HEAD-a, image sa
# labelama kao iz CI-ja, mreža `edge` i običan Caddy na 172.30.0.10 kao edge.
#   bash tests/deploy/simulate.sh            (SKIP_BUILD=1: koristi već izgrađen image za HEAD)
# COMPAT_SHA=<sha>: stariji commit čiji image mora raditi sa NOVIM bundle-om (podrazumijevano: commit koji je dodao
# /health; nedostupan commit, npr. plitak clone, preskače taj korak uz poruku).
# Projekat je `ac-sim` (ne `aleksic-capital`: to ime ima lokalni dev compose i njegov pgdata).
# SITE_DIR je tests/deploy/.site/ (u .gitignore), sa lažnim .env. Sve što napravi, na kraju briše.
# Jedina razlika od servera: izvori uploads/import foldera su u tests/deploy/.site/ umjesto /data/... (na Mac-u /data ne
# postoji); test create_host_path radi baš sa originalnom putanjom.
set -Eeuo pipefail
cd "$(dirname "$0")/../.."

SHA=$(git rev-parse HEAD)
IMAGE=ghcr.io/drasko24/aleksic-capital:$SHA
SITE="$PWD/tests/deploy/.site"
P=ac-sim
EDGE_CADDY=caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
CURL=curlimages/curl:8.17.0
OWNER_EMAIL=owner@ac.test
OWNER_PASSWORD='Sim-Lozinka-2026-xQ'
PASS=0 FAIL=0 CREATED_EDGE=0 OLD_IMAGE=

ok() { PASS=$((PASS + 1)); printf '  ok   %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); printf '  FAIL %s\n' "$1"; }
skip() { printf '  skip %s\n' "$1"; }
check() { # <opis> <komanda...>
  local what=$1
  shift
  local out
  if out=$("$@" 2>&1); then ok "$what"; else
    bad "$what"
    printf '%s\n' "$out" | tail -n 5 | sed 's/^/       /'
  fi
}
compose() {
  docker compose -p "$P" --project-directory "$SITE" -f "$SITE/bundle/compose.yml" \
    --env-file "$SITE/state/image.env" "$@"
}
psql_owner() { compose exec -T db psql -U ac_owner -d aleksic_capital -Atc "$1"; }
# curl sa kontejnera na mreži edge sa zadatom adresom (klijent ili „drugi sajt“); $SITE/in je dostupan kao /in.
curl_from() { # <ip> <curl argumenti...>
  local ip=$1
  shift
  docker run --rm --network edge --ip "$ip" -v "$SITE/in:/in:ro" "$CURL" -sS --max-time 60 "$@"
}
EDGE=(--resolve ac.test:443:172.30.0.10)
node_in_image() { # <js> (sharp i Node iz produkcijskog image-a, sa pisanjem u $SITE/in)
  docker run --rm --platform linux/amd64 --network none --user "$(id -u):$(id -g)" -v "$SITE/in:/out" \
    --entrypoint node "$IMAGE" -e "$1"
}
sign_in_fail() { # <ip> <lažni XFF> <url> [curl argumenti...]
  local ip=$1 xff=$2 url=$3
  shift 3
  curl_from "$ip" -k -o /dev/null -H "Origin: https://ac.test" -H "X-Forwarded-For: $xff" \
    -H "Content-Type: application/json" -d '{"email":"nema@ac.test","password":"Pogresna-1!"}' \
    "$@" "$url/api/auth/sign-in/email"
}
rate_keys() { psql_owner "select key from rate_limit where key like '%|/sign-in/email'"; }
use_local_paths() { # izvori bind mountova iz bundle-a prelaze na $SITE (vidi zaglavlje)
  sed -i.orig "s#source: /data/sites/aleksic-capital/uploads#source: $SITE/uploads#; s#source: /data/sites/aleksic-capital/import#source: $SITE/import#" "$SITE/bundle/compose.yml"
  rm "$SITE/bundle/compose.yml.orig"
}
wait_health() { # <broj pokušaja>
  for _ in $(seq 1 "$1"); do
    curl_from 172.30.0.50 -k -f -o /dev/null "${EDGE[@]}" https://ac.test/health 2>/dev/null && return 0
    sleep 1
  done
  return 1
}

# Fajlove u $SITE prave kontejneri (npr. UID 1000), a runner je drugi korisnik: sa hosta rm pada (Docker Desktop to maskira).
# Zato se sadržaj briše kroz kontejner (već povučena Caddy/alpine slika), pa tek onda sa hosta.
wipe_site() {
  [[ -e $SITE ]] || return 0
  docker run --rm -v "$SITE:/d" --entrypoint sh "$EDGE_CADDY" -c 'rm -rf /d/* /d/.[!.]* /d/..?*' >/dev/null 2>&1
  rm -rf "$SITE" 2>/dev/null
  [[ ! -e $SITE ]]
}

cleanup() {
  local rc=$? crc=0 # rc = ishod provjera; čišćenje ga ne prikriva, a njegova greška se nikad ne guta
  set +e
  compose --profile migrate --profile import down -v --remove-orphans >/dev/null 2>&1 || true
  docker rm -f ac-sim-edge >/dev/null 2>&1 || true
  ((CREATED_EDGE)) && docker network rm edge >/dev/null 2>&1 || true
  [[ -n $OLD_IMAGE ]] && docker rmi -f "$OLD_IMAGE" >/dev/null 2>&1 || true
  if ! wipe_site; then
    echo "cleanup: $SITE se nije dao obrisati (fajlovi drugog korisnika?):" >&2
    ls -la "$SITE" 2>&1 | head -n 10 | sed 's/^/cleanup:   /' >&2
    crc=1
  fi
  if ((rc == 0 && crc != 0)); then
    echo "cleanup: provjere su prošle, ali čišćenje nije; izlaz 1" >&2
    exit 1
  fi
  exit "$rc"
}
trap cleanup EXIT

echo "== image $IMAGE"
wipe_site && mkdir -p "$SITE/bundle" "$SITE/state" "$SITE/uploads" "$SITE/import" "$SITE/in"
git archive --format=tar HEAD:deploy | tar -x -C "$SITE/bundle"
BUNDLE_HASH=$(sh tests/deploy/bundle-hash.sh "$SITE/bundle")
if [[ ${SKIP_BUILD:-} != 1 ]] || ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  docker buildx build --platform linux/amd64 --load -q -t "$IMAGE" \
    --build-arg SITE_DOMAIN=ac.test --build-arg REVISION="$SHA" \
    --build-arg BUNDLE_SHA256="$BUNDLE_HASH" . >/dev/null
fi
echo "IMAGE_TAG=$SHA" >"$SITE/state/image.env"
cat >"$SITE/.env" <<'EOF'
POSTGRES_PASSWORD=sim-superuser
AC_OWNER_PASSWORD=sim-owner
AC_APP_PASSWORD=sim-app
DATABASE_URL=postgres://ac_app:sim-app@db:5432/aleksic_capital
MIGRATE_DATABASE_URL=postgres://ac_owner:sim-owner@db:5432/aleksic_capital
BETTER_AUTH_URL=https://ac.test
TRUSTED_PROXIES=172.30.2.10,172.30.0.10
SMTP_HOST=smtp.sim.invalid
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=sim
SMTP_PASS=sim-smtp
MAIL_FROM=Aleksic Capital <no-reply@ac.test>
UPLOADS_DIR=/app/uploads
SITE_INDEXABLE=false
HIBP_ENABLED=false
EOF
# Tajna se generiše pri svakom pokretanju: u repou nema vrijednosti nalik tajni.
echo "BETTER_AUTH_SECRET=$(openssl rand -hex 32)" >>"$SITE/.env"

if ! docker network inspect edge >/dev/null 2>&1; then
  docker network create --subnet 172.30.0.0/24 --ip-range 172.30.0.128/25 edge >/dev/null
  CREATED_EDGE=1
fi

echo "== bundle i image"
check "hash deploy/ ($BUNDLE_HASH) = labela image-a" \
  test "$(docker image inspect -f '{{index .Config.Labels "deploy.bundle-sha256"}}' "$IMAGE")" = "$BUNDLE_HASH"
check "labela revision = HEAD" \
  test "$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$IMAGE")" = "$SHA"
check "image je linux/amd64" test "$(docker image inspect -f '{{.Architecture}}' "$IMAGE")" = amd64
check "image-check.sh (bez dev alata, USER node, sharp)" bash tests/deploy/image-check.sh "$IMAGE"

echo "== uploads ne postoji → app i web ne startaju (create_host_path: false)"
if [[ -e /data/sites/aleksic-capital/uploads ]]; then
  bad "/data/sites/aleksic-capital/uploads postoji na ovom računaru; test nije moguć"
else
  compose up -d app web >/dev/null 2>&1 || true
  running=$(compose ps --status running --services 2>/dev/null | grep -cE '^(app|web)$' || true)
  check "app i web ne rade" test "$running" = 0
  compose down -v >/dev/null 2>&1 || true
fi

# Od ovdje: uploads i import iz SITE_DIR (vidi zaglavlje). 0777: UID 1000 u kontejneru nije UID korisnika ovog računara.
use_local_paths
chmod 0777 "$SITE/uploads" "$SITE/in"

echo "== migracije kao ac_owner"
check "compose --profile migrate run --rm migrate" compose --profile migrate run --rm migrate
check "migrate drugi put: ništa za primjenu" bash -c "docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' \
  --env-file '$SITE/state/image.env' --profile migrate run --rm migrate 2>&1 | grep -q 'Primijenjeno migracija: 0'"
check "tabele su vlasništvo ac_owner" \
  test "$(psql_owner "select tableowner from pg_tables where tablename = 'property'")" = ac_owner
check "ac_app ne može DDL" bash -c "! docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' \
  --env-file '$SITE/state/image.env' exec -T -e PGPASSWORD=sim-app db \
  psql -h 127.0.0.1 -U ac_app -d aleksic_capital -c 'create table sim_ddl (id int)'"
check "ac_app ne može mijenjati audit_log" bash -c "! docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' \
  --env-file '$SITE/state/image.env' exec -T -e PGPASSWORD=sim-app db \
  psql -h 127.0.0.1 -U ac_app -d aleksic_capital -c 'delete from audit_log'"
check "pg_dump -U ac_owner kroz exec -T db (socket, bez lozinke)" \
  bash -c "docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' \
  --env-file '$SITE/state/image.env' exec -T db pg_dump -U ac_owner -Fc aleksic_capital | wc -c | grep -qv '^ *0$'"
check "pg_restore --list kroz exec -T db (bez lozinke)" \
  bash -c "docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' \
  --env-file '$SITE/state/image.env' exec -T db sh -c 'pg_dump -U ac_owner -Fc aleksic_capital > /tmp/sim.dump && pg_restore --list /tmp/sim.dump | grep -q property'"

echo "== up -d --wait"
compose up -d --wait --wait-timeout 120 >/dev/null 2>&1 || {
  bad "compose up -d --wait"
  compose logs --tail 30 app
  exit 1
}
docker run -d --name ac-sim-edge --network edge --ip 172.30.0.10 \
  -v "$PWD/tests/deploy/edge.Caddyfile:/etc/caddy/Caddyfile:ro" "$EDGE_CADDY" >/dev/null
wait_health 30 || true

echo "== lanac edge → web → app"
check "GET /health kroz edge = 200, tijelo ok" bash -c "test \"\$(docker run --rm --network edge --ip 172.30.0.50 $CURL -sk \
  --resolve ac.test:443:172.30.0.10 https://ac.test/health)\" = ok"
check "app radi kao uid 1000, root FS je read-only" bash -c "docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' \
  --env-file '$SITE/state/image.env' exec -T app sh -c 'test \"\$(id -u)\" = 1000 && ! touch /app/x 2>/dev/null && touch /app/uploads/.w && rm /app/uploads/.w'"
check "app nema lozinke baze (superuser, owner, app) ni MIGRATE_DATABASE_URL u env-u" \
  compose exec -T app sh -c 'test -z "$POSTGRES_PASSWORD$AC_OWNER_PASSWORD$AC_APP_PASSWORD$MIGRATE_DATABASE_URL" && test -n "$DATABASE_URL"'
check "db nema tajne app-a ni URL-ove" compose exec -T db sh -c 'test -z "$BETTER_AUTH_SECRET$SMTP_PASS$DATABASE_URL$MIGRATE_DATABASE_URL"'
check "migrate nema tajne app-a, ni lozinke superuser-a/app-a, ima samo MIGRATE_DATABASE_URL" compose --profile migrate run --rm --no-deps \
  --entrypoint sh migrate -c 'test -z "$BETTER_AUTH_SECRET$SMTP_PASS$POSTGRES_PASSWORD$AC_APP_PASSWORD$DATABASE_URL" && test -n "$MIGRATE_DATABASE_URL"'
check "import ima DATABASE_URL (ac_app), nema owner/superuser" compose --profile import run --rm --no-deps \
  --entrypoint sh import -c 'test -z "$BETTER_AUTH_SECRET$SMTP_PASS$POSTGRES_PASSWORD$AC_OWNER_PASSWORD$MIGRATE_DATABASE_URL" && test -n "$DATABASE_URL"'
check "TRACE kroz edge = 405 (web)" bash -c "test \"\$(docker run --rm --network edge --ip 172.30.0.50 $CURL -sk -o /dev/null -w '%{http_code}' \
  -X TRACE --resolve ac.test:443:172.30.0.10 https://ac.test/)\" = 405"
check "tijelo > 1 MB na običnoj ruti = 413 (web)" bash -c "head -c 2000000 /dev/zero > '$SITE/in/body2m.bin'; test \"\$(docker run --rm --network edge --ip 172.30.0.50 -v '$SITE/in:/in:ro' $CURL -sk -o /dev/null -w '%{http_code}' \
  --resolve ac.test:443:172.30.0.10 -H 'Content-Type: application/json' -H 'Origin: https://ac.test' --data-binary @/in/body2m.bin https://ac.test/api/auth/sign-in/email)\" = 413"

echo "== .next/cache je tmpfs: restart ga briše"
compose exec -T app sh -c 'echo marker > /app/.next/cache/sim-marker && test -f /app/.next/cache/sim-marker' >/dev/null 2>&1
check "marker u .next/cache prije restarta" compose exec -T app test -f /app/.next/cache/sim-marker
compose restart app >/dev/null 2>&1
wait_health 60 || true
check "poslije restarta app-a marker ne postoji" bash -c "! docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' \
  --env-file '$SITE/state/image.env' exec -T app test -f /app/.next/cache/sim-marker"
check ".next/cache je tmpfs (ne volume, ne overlay)" compose exec -T app sh -c 'grep -q " /app/.next/cache tmpfs " /proc/mounts'

echo "== create-owner kroz compose (pty) i prijava kroz edge"
check "create-owner.mjs kreira vlasnika" bash -c "python3 tests/deploy/pty-answer.py 'Email: =$OWNER_EMAIL' 'Ime i prezime: =Sim Vlasnik' \
  'Lozinka (min. 10 znakova): =$OWNER_PASSWORD' 'Ponovite lozinku: =$OWNER_PASSWORD' -- \
  docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' --env-file '$SITE/state/image.env' \
  exec app node scripts/create-owner.mjs | grep -q 'Owner kreiran'"
check "vlasnik u bazi sa ulogom owner" test "$(psql_owner "select role from \"user\" where email = '$OWNER_EMAIL'")" = owner
HDRS=$(curl_from 172.30.0.50 -k -D - -o /dev/null "${EDGE[@]}" -H "Origin: https://ac.test" -H "Content-Type: application/json" \
  -d "{\"email\":\"$OWNER_EMAIL\",\"password\":\"$OWNER_PASSWORD\"}" https://ac.test/api/auth/sign-in/email || true)
COOKIE=$(printf '%s\n' "$HDRS" | tr -d '\r' | sed -n 's/^[Ss]et-[Cc]ookie: \([^;]*\);.*/\1/p' | paste -sd ';' - | sed 's/;/; /g')
check "prijava kroz edge → web → app daje sesiju" test -n "$COOKIE"

echo "== uvoz stanova (import servis) i /media"
# Probni folder: STAN3 iz scripts/data/stanovi.ts (6 fotografija); ostali folderi nedostaju i ne uvoze se.
mkdir -p "$SITE/import/STAN3"
chmod 0777 "$SITE/import"
node_in_image "
const sharp = require('sharp');
(async () => {
  for (let i = 1; i <= 6; i++) {
    await sharp({ create: { width: 1800, height: 1200, channels: 3, background: { r: 40 * i, g: 90, b: 160 - 20 * i } } })
      .composite([{ input: { create: { width: 600, height: 400, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 } } }, top: 100, left: 100 }])
      .jpeg().toFile('/out/p' + i + '.jpg');
  }
})();
"
cp "$SITE"/in/p?.jpg "$SITE/import/STAN3/"
rm -f "$SITE"/in/p?.jpg
check "import (dry-run) ne upisuje ništa" bash -c "docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' \
  --env-file '$SITE/state/image.env' --profile import run --rm import 2>&1 | grep -q DRY-RUN && test \"\$(docker compose -p $P --project-directory '$SITE' \
  -f '$SITE/bundle/compose.yml' --env-file '$SITE/state/image.env' exec -T db psql -U ac_owner -d aleksic_capital -Atc 'select count(*) from property')\" = 0"
compose --profile import run --rm import --apply >"$SITE/in/import.log" 2>&1 || true
check "import --apply upisuje stan (STAN3 objavljen ili nacrt)" bash -c "grep -q APPLY '$SITE/in/import.log' && grep -qE 'STAN3 +(published|draft)' '$SITE/in/import.log'"
check "u bazi su fotografije uvezenog oglasa (>= 6)" bash -c "test \"\$(docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' \
  --env-file '$SITE/state/image.env' exec -T db psql -U ac_owner -d aleksic_capital -Atc 'select count(*) from property_image')\" -ge 6"
WEBP=$(cd "$SITE/uploads" && find properties -name '*.webp' | LC_ALL=C sort | head -1 || true)
check "uvoz je napisao WebP varijante na uploads (vlasnik 1000)" test -n "$WEBP"
compose restart app >/dev/null 2>&1 # poslije uvoza: restart briše Data Cache (docs/deploy.md)
wait_health 60 || true
check "/media/<ključ>-<w>.webp kroz edge → web" bash -c "docker run --rm --network edge --ip 172.30.0.50 $CURL -sk -o /dev/null -w '%{http_code} %{content_type}' \
  --resolve ac.test:443:172.30.0.10 https://ac.test/media/$WEBP | grep -q '^200 image/webp'"
check "/media sa Cache-Control immutable" bash -c "docker run --rm --network edge --ip 172.30.0.50 $CURL -sk -D - -o /dev/null \
  --resolve ac.test:443:172.30.0.10 https://ac.test/media/$WEBP | grep -qi '^cache-control: public, max-age=31536000, immutable'"
check "/media sa nepoznatim oblikom putanje = 404 (web, ne app)" bash -c "test \"\$(docker run --rm --network edge --ip 172.30.0.50 $CURL -sk -o /dev/null -w '%{http_code}' \
  --resolve ac.test:443:172.30.0.10 'https://ac.test/media/../etc/passwd')\" = 404"
compose stop app >/dev/null 2>&1
check "/media servira web (radi i kad je app zaustavljen)" bash -c "docker run --rm --network edge --ip 172.30.0.50 $CURL -sk -o /dev/null -w '%{http_code}' \
  --resolve ac.test:443:172.30.0.10 https://ac.test/media/$WEBP | grep -q '^200'"
# 502 dok app ne radi: Caddy sajta upisuje zahtjev u error log, ali bez tokena i Referer-a.
docker run --rm --network edge --ip 172.30.0.50 $CURL -sk -m 30 -o /dev/null --resolve ac.test:443:172.30.0.10 \
  -H "Referer: https://ac.test/nova-lozinka?token=SIMREFTAJNA" \
  "https://ac.test/api/auth/verify-email?token=SIMTAJNA&callbackURL=/" >/dev/null 2>&1 || true
web_log=$(compose logs web 2>&1)
check "error log web-a: zahtjev upisan, token i Referer nisu" bash -c \
  'grep -q "token=REDACTED" <<<"$1" && ! grep -q "SIMTAJNA\|SIMREFTAJNA" <<<"$1"' _ "$web_log"
compose up -d --wait app >/dev/null 2>&1

echo "== upload kroz edge + web (15 MB prolazi, 17 MB odbijen)"
PROPERTY_ID=$(psql_owner "select id from property order by created_at limit 1")
node_in_image "
const sharp = require('sharp');
const fs = require('node:fs');
(async () => {
  // Valjan PNG ispod 15 MB, dopunjen nulama (iza IEND) do tačno 15 000 000 B: veličina tijela je kao kod prave fotografije.
  let w = 2300;
  for (;;) {
    const buf = await sharp({ create: { width: w, height: 2000, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).png({ compressionLevel: 1 }).toBuffer();
    if (buf.length < 15_000_000) { fs.writeFileSync('/out/big15.png', Buffer.concat([buf, Buffer.alloc(15_000_000 - buf.length)])); break; }
    w -= 100;
  }
})();
"
head -c 17000000 /dev/zero >"$SITE/in/big17.bin"
upload() { # <fajl u /in> <uploadId> → ispisuje tijelo odgovora, pa kod u posljednjem redu
  curl_from 172.30.0.50 -k -w '\n%{http_code}' "${EDGE[@]}" -H "Origin: https://ac.test" -H "Cookie: $COOKIE" \
    -H "Content-Type: image/png" --data-binary "@/in/$1" \
    "https://ac.test/api/admin/photos?propertyId=$PROPERTY_ID&uploadId=$2" 2>&1 || true
}
out15=$(upload big15.png "$(python3 -c 'import uuid; print(uuid.uuid4())')")
code15=${out15##*$'\n'}
check "upload 15 MB kroz edge + web + app: 201 (dobio $code15)" test "$code15" = 201
out17=$(upload big17.bin "$(python3 -c 'import uuid; print(uuid.uuid4())')")
code17=${out17##*$'\n'}
check "upload 17 MB odbijen sa 413 (dobio $code17)" test "$code17" = 413
check "413 za 17 MB dolazi iz web-a (bez JSON greške aplikacije)" bash -c '! grep -q too_large <<<"$1"' _ "$out17"

echo "== novi bundle dok sajt radi (kopiranje iz ugovora: find -mindepth 1 -delete + tar)"
find "$SITE/bundle" -mindepth 1 -delete
git archive --format=tar HEAD:deploy | tar -x -C "$SITE/bundle"
use_local_paths
sed -i.orig 's/header X-Content-Type-Options nosniff/header X-Sim-Bundle novi/' "$SITE/bundle/caddy/Caddyfile"
rm "$SITE/bundle/caddy/Caddyfile.orig"
sim_header() {
  curl_from 172.30.0.50 -sk -D - -o /dev/null "${EDGE[@]}" https://ac.test/health | grep -qi '^x-sim-bundle: novi'
}
for _ in $(seq 1 45); do sim_header && break; sleep 1; done
check "web primijeni Caddyfile iz novog bundle-a (--watch, bez restarta)" sim_header

echo "== IP klijenta"
psql_owner "delete from rate_limit" >/dev/null 2>&1 || true
sign_in_fail 172.30.0.50 1.2.3.4 https://ac.test "${EDGE[@]}" || true
keys=$(rate_keys)
check "kroz edge: app vidi 172.30.0.50 (ključ rate limita), lažni X-Forwarded-For 1.2.3.4 se ignoriše" \
  bash -c 'grep -q "^172.30.0.50|" <<<"$1" && ! grep -q "1.2.3.4" <<<"$1"' _ "$keys"
psql_owner "delete from rate_limit" >/dev/null 2>&1 || true
sign_in_fail 172.30.0.51 172.30.0.10 http://aleksic-capital-web -H "Host: ac.test" -H "X-Forwarded-Proto: https" || true
keys=$(rate_keys)
check "direktno na web sa drugog kontejnera na edge: 172.30.0.51, lažni XFF (adresa edge-a) se ignoriše" \
  bash -c 'grep -q "^172.30.0.51|" <<<"$1" && ! grep -q "^172.30.0.10|" <<<"$1"' _ "$keys"
check "app nije na mreži edge (jedini ulaz je web), db samo na internal" bash -c "
  nets() { docker inspect -f '{{range \$k, \$v := .NetworkSettings.Networks}}{{\$k}} {{end}}' \"\$(docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' --env-file '$SITE/state/image.env' ps -q \$1)\"; }
  ! nets app | grep -q edge && ! nets db | grep -q -e edge -e egress && nets web | grep -q edge"

echo "== izlaz na internet"
check "db nema izlaz" bash -c "! docker compose -p $P --project-directory '$SITE' -f '$SITE/bundle/compose.yml' \
  --env-file '$SITE/state/image.env' exec -T db wget -q -T 3 -O /dev/null http://1.1.1.1"
check "app dolazi do smtp-relay.brevo.com:587" compose exec -T app node -e \
  "const s=require('net').connect(587,'smtp-relay.brevo.com',()=>process.exit(0));s.setTimeout(5000,()=>process.exit(1));s.on('error',()=>process.exit(1))"

echo "== /health kad baza ne odgovara"
compose pause db >/dev/null 2>&1
start=$(date +%s)
code=$(curl_from 172.30.0.50 -k -o /dev/null -w '%{http_code}' "${EDGE[@]}" https://ac.test/health || true)
took=$(($(date +%s) - start))
compose unpause db >/dev/null 2>&1
check "503 (dobio $code)" test "$code" = 503
check "najviše ~2 s u app-u (ukupno sa curl kontejnerom ${took}s, granica 4)" test "$took" -le 4
check "/health se vraća na 200 kad se baza vrati" wait_health 30

echo "== stari image + novi bundle (kompatibilnost unazad)"
COMPAT_SHA=${COMPAT_SHA:-$(git log --diff-filter=A --format=%H -1 -- src/app/health/route.ts 2>/dev/null || true)}
if [[ -z $COMPAT_SHA ]] || ! git cat-file -e "$COMPAT_SHA^{commit}" 2>/dev/null || [[ $COMPAT_SHA == "$SHA" ]]; then
  skip "stari commit nije dostupan (plitak clone ili nema starijeg release-a); postavi COMPAT_SHA"
else
  OLD_IMAGE=ghcr.io/drasko24/aleksic-capital:$COMPAT_SHA
  old_src=$(mktemp -d)
  git archive --format=tar "$COMPAT_SHA" | tar -x -C "$old_src"
  docker buildx build --platform linux/amd64 --load -q -t "$OLD_IMAGE" --build-arg SITE_DOMAIN=ac.test --build-arg REVISION="$COMPAT_SHA" "$old_src" >/dev/null
  rm -rf "$old_src"
  compose down >/dev/null 2>&1 # volumeni (pgdata) ostaju
  echo "IMAGE_TAG=$COMPAT_SHA" >"$SITE/state/image.env"
  check "stari image ($COMPAT_SHA) startuje sa novim bundle-om (up --wait)" compose up -d --wait --wait-timeout 120
  check "stari image: /health = 200 kroz edge" wait_health 30
  check "stari image: migrate sa novim bundle-om prolazi" compose --profile migrate run --rm migrate
  echo "IMAGE_TAG=$SHA" >"$SITE/state/image.env"
  check "povratak na novi image (up --wait)" compose up -d --wait --wait-timeout 120
  check "novi image: /health = 200 kroz edge" wait_health 30
fi

echo "== rezultat: $PASS ok, $FAIL pad"
((FAIL == 0))
