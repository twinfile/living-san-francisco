#!/bin/sh
# Deploy or update from your machine:  deploy/push.sh user@server [tunnel|caddy|none]
# Sends the committed code, removes what the repository no longer holds, sends the city if the server lacks this
# version, builds, restarts, checks health.
set -e
cd "$(dirname "$0")/.."; . tools/city.sh; H=$1; P=${2:-tunnel}; D=${DIR:-/opt/living-$CITY}; [ -n "$H" ] || { sed -n '2,4p' "$0"; exit 1; }
. "$CITY_DIR/tiles.env"; PROFILE=$([ "$P" = none ] || echo "--profile $P")
[ -z "$(git status --porcelain)" ] || echo "note: uncommitted changes are not deployed"
git archive HEAD | ssh "$H" "mkdir -p $D && tar -xf - -C $D"
# The archive adds and replaces files but removes none. A feed that has moved would stay in its old place and be built
# into the image, so take away every file git has held that this commit does not. The server's own files are never listed.
{ git -c core.quotepath=off log --all --no-renames --pretty=format: --name-only | sort -u; git -c core.quotepath=off ls-tree -r --name-only HEAD; git -c core.quotepath=off ls-tree -r --name-only HEAD; } \
  | sort | uniq -u | grep -v -e '^$' -e '^\.env' -e '^web/public/city/' -e '^release/' -e '^data/' \
  | ssh "$H" "cd $D && n=0; while IFS= read -r f; do [ -f \"\$f\" ] || continue; rm -f -- \"\$f\"; rmdir -p -- \"\$(dirname -- \"\$f\")\" 2>/dev/null || true; n=\$((n+1)); done; [ \$n = 0 ] || echo \"removed \$n files that have moved or gone\""
for f in .env .env.tunnel; do [ ! -f "$f" ] || scp -q "$f" "$H:$D/$f"; done; ssh "$H" "cd $D && chmod 600 .env .env.tunnel 2>/dev/null || true"
if ! ssh "$H" "cd $D && [ -f web/public/city/meta.json ] && grep -q '\"v\":\"$(echo "$CITY_FILE" | sed 's/.*-\(.*\)\.tar/\1/')\"' web/public/city/meta.json"; then
  echo "sending the city ($CITY_FILE)"; ssh "$H" "mkdir -p $D/release"; rsync -P "release/$CITY_FILE" "$H:$D/release/"; ssh "$H" "cd $D && sh tools/get-city.sh release/$CITY_FILE && rm -f release/$CITY_FILE"
fi
# Building records (r/), overlays (o/), the list of past maps (past/) and the city to come (future/) are small layers beside the tiles (a
# city may have none). They are sent whenever they differ; the server reads its files once, so if only they changed it is restarted to see them.
NEW=; for k in r o past future years tours; do [ ! -f "$TILES/$k/meta.json" ] && [ ! -f "$TILES/$k/maps.json" ] && [ ! -f "$TILES/$k/tours.json" ] || NEW=$NEW$(rsync -ai --no-owner --no-group --delete "$TILES/$k/" "$H:$D/web/public/city/$k/"); done
WAS=$(ssh "$H" "cd $D && docker compose ps -q app 2>/dev/null" || true)
ssh "$H" "cd $D && docker compose $PROFILE up -d --build --remove-orphans && docker image prune -f >/dev/null"
[ -z "$NEW" ] || { echo "sent the layers beside the tiles"; [ "$WAS" != "$(ssh "$H" "cd $D && docker compose ps -q app")" ] || ssh "$H" "cd $D && docker compose restart app"; }
echo "waiting for health"; ssh "$H" "cd $D && for i in \$(seq 1 24); do s=\$(docker inspect -f '{{.State.Health.Status}}' \$(docker compose ps -q app)); [ \"\$s\" = healthy ] && break; sleep 5; done; curl -fsS localhost:8787/api/health && echo"
