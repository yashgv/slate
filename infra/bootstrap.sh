#!/usr/bin/env bash
# One-time (and safe to re-run) setup of Slate's AWS home and GitHub wiring.
#
#   AWS_PROFILE=student bash infra/bootstrap.sh
#
#  1. deploys infra/slate.yml (stack "slate": EC2 + EIP, ECR, S3, deploy role, alarms)
#  2. stores settings and secrets in SSM Parameter Store under /slate/ (SecureString):
#       OPENROUTER_API_KEY and optional GEMINI/GROQ/CEREBRAS/JINA keys from your local .env,
#       RENDERER_TOKEN, ANALYTICS_SALT, METRICS_TOKEN generated once and never overwritten,
#       DOMAIN and SITE_URL
#  3. sets the GitHub repository variables the pipeline reads
#  4. prints the DNS record to add for the domain
#
# Secrets are read from .env and sent only to your own AWS account; nothing is printed.
set -euo pipefail
# Git Bash on Windows would rewrite "/slate/NAME" into a Windows path before aws.exe sees it.
export MSYS_NO_PATHCONV=1

STACK=${STACK:-slate}
REGION=${AWS_REGION:-$(aws configure get region || echo eu-north-1)}
REPO=${REPO:-yashgv/slate}
DOMAIN=${DOMAIN:-slate.eivora.app}
ENV_FILE=${ENV_FILE:-.env}
export AWS_DEFAULT_REGION=$REGION
cd "$(dirname "$0")/.."

say() { printf '\n== %s\n' "$*"; }

say "account"
aws sts get-caller-identity --query '[Account,Arn]' --output text

say "GitHub OIDC provider"
OIDC=$(aws iam list-open-id-connect-providers --query "OpenIDConnectProviderList[?ends_with(Arn, 'token.actions.githubusercontent.com')].Arn | [0]" --output text)
if [ -z "$OIDC" ] || [ "$OIDC" = None ]; then
  OIDC=$(aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com \
    --client-id-list sts.amazonaws.com --query OpenIDConnectProviderArn --output text)
fi
echo "$OIDC"

# Repositories with immutable OIDC subjects sign tokens as repo:owner@id/name@id:... instead of repo:owner/name:...
IMMUTABLE=$(gh api "repos/$REPO/actions/oidc/customization/sub" --jq 'select(.use_immutable_subject) | .sub_claim_prefix | sub("^repo:"; "")' 2>/dev/null || true)
[ -n "$IMMUTABLE" ] && echo "immutable OIDC subject: repo:$IMMUTABLE"

say "stack $STACK in $REGION (first run: about 3 minutes)"
aws cloudformation deploy \
  --stack-name "$STACK" \
  --template-file infra/slate.yml \
  --capabilities CAPABILITY_NAMED_IAM \
  --no-fail-on-empty-changeset \
  --parameter-overrides "GitHubOidcProviderArn=$OIDC" "GitHubRepo=$REPO" "GitHubRepoImmutable=$IMMUTABLE" \
  --tags app=slate
out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
INSTANCE=$(out InstanceId); IP=$(out PublicIp); SSLIP=$(out SslipHost); BUCKET=$(out Bucket); REGISTRY=$(out EcrRegistry); ROLE=$(out DeployRoleArn)
printf 'instance %s  ip %s\nbucket %s\nregistry %s\nrole %s\n' "$INSTANCE" "$IP" "$BUCKET" "$REGISTRY" "$ROLE"

say "settings and secrets -> SSM /slate/"
put() { # name value [String|SecureString]
  aws ssm put-parameter --name "/slate/$1" --value "$2" --type "${3:-SecureString}" --overwrite >/dev/null
  echo "  /slate/$1"
}
exists() { aws ssm get-parameter --name "/slate/$1" >/dev/null 2>&1; }
from_env() { [ -f "$ENV_FILE" ] && sed -n "s/^$1=//p" "$ENV_FILE" | tail -1 | sed -e 's/^["'\'']//' -e 's/["'\'']$//' || true; }
generated() { exists "$1" || put "$1" "$(openssl rand -base64 33 | tr -d '/+=' | cut -c1-40)"; }

key=$(from_env OPENROUTER_API_KEY)
if [ -n "$key" ]; then put OPENROUTER_API_KEY "$key"; elif ! exists OPENROUTER_API_KEY; then echo "OPENROUTER_API_KEY missing from $ENV_FILE" >&2; exit 1; fi
for optional in GEMINI_API_KEY GROQ_API_KEY CEREBRAS_API_KEY JINA_API_KEY; do
  v=$(from_env "$optional"); [ -n "$v" ] && put "$optional" "$v"
done
generated RENDERER_TOKEN
generated ANALYTICS_SALT
generated METRICS_TOKEN
put DOMAIN "$DOMAIN" String
put SITE_URL "https://$DOMAIN" String

# Until the domain's DNS points here, the pipeline verifies through the sslip.io name.
SITE="https://$DOMAIN"
if [ "$(dig +short "$DOMAIN" 2>/dev/null | tail -1 || true)" != "$IP" ] && \
   [ "$(nslookup "$DOMAIN" 2>/dev/null | awk '/^Address: /{a=$2} END{print a}')" != "$IP" ]; then
  SITE="https://$SSLIP"
fi

say "GitHub repository variables ($REPO)"
for kv in "AWS_REGION=$REGION" "AWS_ROLE_ARN=$ROLE" "INSTANCE_ID=$INSTANCE" "ARTIFACT_BUCKET=$BUCKET" "ECR_REGISTRY=$REGISTRY" "SITE_URL=$SITE"; do
  gh variable set "${kv%%=*}" --repo "$REPO" --body "${kv#*=}"
  echo "  ${kv%%=*}"
done

say "next"
cat <<EOF
  DNS at name.com:  A record  ${DOMAIN%%.*}  ->  $IP   (TTL 300)
  Until then:       https://$SSLIP
  The pipeline verifies against: $SITE  (re-run this script after DNS to switch it to the domain)
  Deploy:           push to main, or: gh workflow run pipeline --repo $REPO --ref main
  Shell on the box: aws ssm start-session --target $INSTANCE
EOF
