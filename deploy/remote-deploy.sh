#!/bin/bash
# Runs ON the EC2 instance (as root, via SSM Run Command from GitHub Actions or by hand in a
# Session Manager shell). Never needs SSH.
#
#   remote-deploy.sh deploy <tag>   pull slate-web:<tag> + slate-renderer:<tag>, start, health-check;
#                                   on failure, restore the previous tag and exit 1
#   remote-deploy.sh rollback       go back to the tag that was live before the current one
#   remote-deploy.sh status         current/previous tag, container health
#   remote-deploy.sh backup         consistent backup (scripts/backup.mjs) copied to S3
#
# Secrets and settings come from SSM Parameter Store under /slate/ (written by
# infra/bootstrap.sh) and are materialised into /srv/slate/.env (mode 600) on every deploy.
set -euo pipefail

APP_DIR=/srv/slate
cd "$APP_DIR"
# AWS_REGION, SLATE_BUCKET, ECR_REGISTRY (written by the instance's user data).
set -a; . /etc/slate.env; set +a
export AWS_DEFAULT_REGION="$AWS_REGION"
COMPOSE=(docker compose -p slate -f "$APP_DIR/docker-compose.prod.yml" --env-file "$APP_DIR/.env")

log() { echo "[$(date -u +%FT%TZ)] $*"; }

public_ip() {
  local t
  t=$(curl -fsS -X PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 60")
  curl -fsS -H "X-aws-ec2-metadata-token: $t" http://169.254.169.254/latest/meta-data/public-ipv4
}

write_env() { # tag
  local tag=$1 tmp name value ip sslip domain
  tmp=$(mktemp)
  chmod 600 "$tmp"
  aws ssm get-parameters-by-path --path /slate/ --recursive --with-decryption \
    --query 'Parameters[].[Name,Value]' --output text |
    while IFS=$'\t' read -r name value; do
      name=${name#/slate/}
      [[ "$name" =~ ^[A-Z][A-Z0-9_]*$ ]] || { log "skipping parameter with odd name: $name"; continue; }
      if [[ "$value" == *"'"* ]]; then log "ERROR: /slate/$name contains a single quote"; exit 1; fi
      printf "%s='%s'\n" "$name" "$value"
    done >"$tmp" || return 1
  ip=$(public_ip) || return 1
  sslip="${ip//./-}.sslip.io"
  domain=$(sed -n "s/^DOMAIN='\(.*\)'$/\1/p" "$tmp")
  {
    echo "TAG='$tag'"
    echo "WEB_IMAGE='$ECR_REGISTRY/slate-web:$tag'"
    echo "RENDERER_IMAGE='$ECR_REGISTRY/slate-renderer:$tag'"
    echo "SITE_ADDRESSES='${domain:+$domain, }$sslip'"
  } >>"$tmp"
  mv "$tmp" "$APP_DIR/.env"
}

ecr_login() {
  aws ecr get-login-password | docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
}

healthy() { # waits for web (and so renderer) to be healthy, then checks the renderer end to end
  local id state i
  for i in $(seq 1 60); do
    id=$("${COMPOSE[@]}" ps -q web || true)
    state=$([ -n "$id" ] && docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || echo starting)
    if [ "$state" = healthy ]; then
      "${COMPOSE[@]}" exec -T web node -e \
        "fetch('http://127.0.0.1:3000/api/health?deep=1').then(async r=>{console.log(await r.text());process.exit(r.ok?0:1)}).catch(e=>{console.error(e);process.exit(1)})" &&
        return 0
      return 1
    fi
    sleep 6
  done
  log "web did not become healthy in 6 minutes"
  return 1
}

# Every step checks its own status: `set -e` is off inside a function called from `if`.
up() { # tag
  write_env "$1" || return 1
  ecr_login || return 1
  log "pulling $1"
  "${COMPOSE[@]}" pull --quiet || { log "pull of $1 failed"; return 1; }
  log "starting $1"
  "${COMPOSE[@]}" up -d --remove-orphans || return 1
  # The containers must actually be running the requested images, not old ones.
  local want got
  want=$(docker image inspect -f '{{.Id}}' "$ECR_REGISTRY/slate-web:$1") || return 1
  got=$(docker inspect -f '{{.Image}}' "$("${COMPOSE[@]}" ps -q web)") || return 1
  [ "$want" = "$got" ] || { log "web is not running $1"; return 1; }
  healthy
}

deploy() {
  local tag=${1:?usage: deploy <tag>} current=""
  [ -f TAG ] && current=$(cat TAG)
  if up "$tag"; then
    if [ -n "$current" ] && [ "$current" != "$tag" ]; then echo "$current" >PREV_TAG; fi
    echo "$tag" >TAG
    docker image prune -f >/dev/null || true
    log "deployed $tag"
  else
    log "deploy of $tag FAILED"
    "${COMPOSE[@]}" logs --tail 80 web renderer || true
    if [ -n "$current" ]; then
      log "restoring $current"
      up "$current" && log "restored $current" || log "restore of $current failed too"
    fi
    exit 1
  fi
}

rollback() {
  [ -f PREV_TAG ] || { log "no previous tag recorded"; exit 1; }
  local prev current
  prev=$(cat PREV_TAG)
  current=$(cat TAG 2>/dev/null || true)
  log "rolling back $current -> $prev"
  up "$prev"
  echo "$prev" >TAG
  [ -n "$current" ] && echo "$current" >PREV_TAG
  log "rolled back to $prev"
}

status() {
  echo "current:  $(cat TAG 2>/dev/null || echo none)"
  echo "previous: $(cat PREV_TAG 2>/dev/null || echo none)"
  "${COMPOSE[@]}" ps
}

backup() {
  "${COMPOSE[@]}" exec -T web node scripts/backup.mjs
  local vol
  vol=$(docker volume inspect -f '{{.Mountpoint}}' slate_lessons)
  aws s3 sync "$vol/backups/" "s3://$SLATE_BUCKET/backups/" --only-show-errors
  log "backup copied to s3://$SLATE_BUCKET/backups/"
}

case "${1:-}" in
  deploy) deploy "${2:-}" ;;
  rollback) rollback ;;
  status) status ;;
  backup) backup ;;
  *) echo "usage: $0 deploy <tag> | rollback | status | backup" >&2; exit 2 ;;
esac
