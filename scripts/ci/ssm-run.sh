#!/usr/bin/env bash
# Run one shell command on the instance through SSM Run Command, stream its result,
# and exit with its status. Used by the deploy and rollback steps of the pipeline.
#
#   bash scripts/ci/ssm-run.sh <instance-id> "<command>" [timeout-seconds]
set -euo pipefail
INSTANCE=${1:?instance id}
COMMAND=${2:?command}
TIMEOUT=${3:-1200}

# Whichever Python really runs (on Windows "python3" can be a Store stub).
PY=""
for p in python3 python; do "$p" -c "" 2>/dev/null && PY=$p && break; done
[ -n "$PY" ] || { echo "python is required" >&2; exit 1; }
params=$("$PY" -c 'import json,sys; print(json.dumps({"commands": [sys.argv[1]], "executionTimeout": [sys.argv[2]]}))' "$COMMAND" "$TIMEOUT")
id=$(aws ssm send-command \
  --instance-ids "$INSTANCE" \
  --document-name AWS-RunShellScript \
  --comment "slate pipeline ${GITHUB_RUN_ID:-manual}" \
  --parameters "$params" \
  --query Command.CommandId --output text)
echo "SSM command $id on $INSTANCE"

deadline=$(( $(date +%s) + TIMEOUT + 60 ))
status=Pending
while [ "$(date +%s)" -lt "$deadline" ]; do
  sleep 10
  status=$(aws ssm get-command-invocation --command-id "$id" --instance-id "$INSTANCE" --query Status --output text 2>/dev/null || echo Pending)
  case "$status" in
    Pending|InProgress|Delayed) echo "  $status…" ;;
    *) break ;;
  esac
done

aws ssm get-command-invocation --command-id "$id" --instance-id "$INSTANCE" \
  --query '[StandardOutputContent, StandardErrorContent]' --output text || true
echo "status: $status"
[ "$status" = Success ]
