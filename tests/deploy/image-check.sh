#!/usr/bin/env bash
# Provjera produkcijskog image-a: bez dev alata, USER node, linux/amd64, sharp radi, skripte su čist JS.
#   bash tests/deploy/image-check.sh <image>      (CI: .github/workflows/ci.yml, job image)
# Pada (izlaz 1) na prvu nepravilnost; ispisuje sve provjere.
set -uo pipefail
IMG=${1:?upotreba: image-check.sh <image>}
FAIL=0
ok() { printf '  ok   %s\n' "$1"; }
bad() { FAIL=1; printf '  FAIL %s\n' "$1"; }
# run <image> <program> [argumenti...]: program zamjenjuje ENTRYPOINT, bez mreže.
run() { local img=$1 prog=$2; shift 2; docker run --rm --platform linux/amd64 --network none --entrypoint "$prog" "$img" "$@"; }

[[ $(docker image inspect -f '{{.Architecture}}' "$IMG") == amd64 ]] && ok "linux/amd64" || bad "arhitektura nije amd64"
[[ $(docker image inspect -f '{{.Config.User}}' "$IMG") == node ]] && ok "USER node" || bad "USER nije node"
[[ $(run "$IMG" id -u 2>&1 | head -c 20) == 1000 ]] && ok "uid 1000" || bad "uid nije 1000"
[[ $(run "$IMG" id -g 2>&1 | head -c 20) == 1000 ]] && ok "gid 1000" || bad "gid nije 1000"

# Dev alati: ni kao paket, ni kao izvršni fajl, nigdje u fajl sistemu image-a.
found=$(run "$IMG" sh -c "find / -xdev \( -path /proc -o -path /sys \) -prune -o \
  \( -type d \( -name drizzle-kit -o -name '@esbuild-kit' -o -name tsx -o -name vitest -o -name playwright -o -name playwright-core -o -name '@playwright' \) \
  -o \( -name esbuild -o -name tsx -o -name drizzle-kit -o -name vitest -o -name playwright \) \) -print" 2>/dev/null)
if [[ -z $found ]]; then ok "nema drizzle-kit, esbuild, tsx, vitest, playwright"; else bad "dev alati u image-u:"; printf '%s\n' "$found" | head -10 | sed 's/^/       /'; fi
run "$IMG" sh -c 'command -v npm npx corepack yarn' >/dev/null 2>&1 && bad "npm/npx/corepack/yarn su u image-u" || ok "nema npm/npx/corepack/yarn"

for f in scripts/migrate.mjs scripts/create-owner.mjs scripts/import-stanovi.mjs server.js drizzle/meta/_journal.json; do
  run "$IMG" test -f "/app/$f" && ok "/app/$f" || bad "/app/$f ne postoji"
done
# Skripte su čist JS: nema TypeScript sintakse koju Node ne zna (učitavanje bi palo na `import` iz .ts).
run "$IMG" sh -c 'cd /app && node --check scripts/migrate.mjs && node --check scripts/create-owner.mjs && node --check scripts/import-stanovi.mjs' >/dev/null 2>&1 \
  && ok "skripte prolaze node --check" || bad "skripte ne prolaze node --check"
run "$IMG" sh -c 'cd /app && ! grep -lE "from \"(tsx|esbuild|drizzle-kit)|require\(\"(tsx|esbuild|drizzle-kit)" scripts/*.mjs' >/dev/null 2>&1 \
  && ok "skripte ne uvoze tsx/esbuild/drizzle-kit" || bad "skripta uvozi dev alat"

# sharp: obrada jedne slike (kreiranje, rotacija, resize, WebP kao u src/lib/server/images.ts).
out=$(run "$IMG" node -e "
const sharp = require('sharp');
sharp({ create: { width: 120, height: 80, channels: 3, background: '#808080' } }).jpeg().toBuffer()
  .then((jpg) => sharp(jpg).rotate().resize({ width: 60 }).webp({ quality: 78 }).toBuffer({ resolveWithObject: true }))
  .then(({ info }) => { if (info.format !== 'webp' || info.width !== 60) throw new Error('neočekivan izlaz'); console.log('sharp-ok'); })
  .catch((e) => { console.error(e.message); process.exit(1); });
" 2>&1)
[[ $out == *sharp-ok* ]] && ok "sharp obrađuje sliku (jpeg → rotate → resize → webp)" || { bad "sharp ne radi"; printf '%s\n' "$out" | tail -3 | sed 's/^/       /'; }

exit $FAIL
