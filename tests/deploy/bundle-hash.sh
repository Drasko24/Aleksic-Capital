#!/bin/sh
# Hash foldera deploy/ tačno komandom iz infra/docs/site-contract.md (istom kao site-deploy).
# Upotreba: sh tests/deploy/bundle-hash.sh [folder]  (podrazumijevano deploy/)
# CI ga računa nad `git archive <sha>:deploy` (isti fajlovi kao na serveru, bez .DS_Store).
set -eu
(cd "${1:-deploy}" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1)
