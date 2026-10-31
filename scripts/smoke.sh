#!/usr/bin/env bash
# Usage: B=http://localhost:3000 bash scripts/smoke.sh   (against a running server; makes no model calls)
# Smoke test against a running production server: accounts, ownership, sharing, revocation, CSRF, collections, labs, practice.
B=${B:-http://localhost:3100}
J=$(mktemp -d)
A="$J/a.txt"; V="$J/v.txt"; X="$J/x.txt"
ok() { printf "  %-58s %s\n" "$1" "$2"; }
req() { # jar method path [json]
  local jar=$1 m=$2 p=$3 d=${4:-}
  if [ -n "$d" ]; then curl -s -b "$jar" -c "$jar" -X "$m" -H "content-type: application/json" -H "origin: $B" -d "$d" -w "\n%{http_code}" "$B$p"
  else curl -s -b "$jar" -c "$jar" -X "$m" -H "origin: $B" -w "\n%{http_code}" "$B$p"; fi
}
code() { tail -n1; }
body() { sed '$d'; }

echo "pages"
for p in / /app /app/trace /app/lab /app/lab/descent /app/lab/sorting /app/lab/search /app/lab/expressions /app/studio /app/practice /app/progress /app/collections /app/shared /app/settings /privacy /c/nonexistenttoken0000000; do
  ok "GET $p" "$(curl -s -o /dev/null -b "$A" -c "$A" -w '%{http_code}' "$B$p")"
done
ok "GET /app/explore (moved)" "$(curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}' "$B/app/explore")"

echo "accounts"
EMAIL="smoke$RANDOM@example.com"
ok "signup weak password -> 400" "$(req "$A" POST /api/auth/signup "{\"email\":\"$EMAIL\",\"password\":\"short\"}" | code)"
ok "signup -> 201" "$(req "$A" POST /api/auth/signup "{\"email\":\"$EMAIL\",\"password\":\"correct horse battery\",\"name\":\"Smoke\"}" | code)"
ok "session shows user" "$(req "$A" GET /api/auth/session | body | grep -o '"email":"[^"]*"')"
ok "duplicate signup -> 409" "$(req "$X" POST /api/auth/signup "{\"email\":\"$EMAIL\",\"password\":\"correct horse battery\"}" | code)"
ok "wrong password -> 401" "$(req "$X" POST /api/auth/signin "{\"email\":\"$EMAIL\",\"password\":\"nope nope nope\"}" | code)"

echo "csrf"
ok "cross-site POST (Sec-Fetch-Site) -> 403" "$(curl -s -o /dev/null -b "$A" -X POST -H 'sec-fetch-site: cross-site' -H 'content-type: application/json' -d '{"name":"x"}' -w '%{http_code}' "$B/api/collections")"
ok "foreign Origin POST -> 403" "$(curl -s -o /dev/null -b "$A" -X POST -H 'origin: https://evil.example' -H 'content-type: application/json' -d '{"name":"x"}' -w '%{http_code}' "$B/api/collections")"

echo "lab -> lesson (no model call), sharing, revocation"
L=$(req "$A" POST /api/labs/descent/lesson '{}' | body | grep -o '"id":"[^"]*"' | cut -d'"' -f4)
ok "lesson from lab" "$L"
ok "owner reads lesson (status)" "$(req "$A" GET /api/lessons/$L | body | grep -o '"status":"[^"]*"')"
ok "lesson has 3 scenes, interactive kind" "$(req "$A" GET /api/lessons/$L | body | grep -o '"kind":"descent"' | head -1)"
ok "stranger reads lesson -> 404" "$(req "$V" GET /api/lessons/$L | code)"
S=$(req "$A" POST /api/lessons/$L/shares '{"mode":"unlisted","expiresInDays":7}' | body)
T=$(echo "$S" | grep -o '"token":"[^"]*"' | head -1 | cut -d'"' -f4); SID=$(echo "$S" | grep -o '"id":"sh_[^"]*"' | head -1 | cut -d'"' -f4)
ok "share link created" "$SID"
ok "stranger with token reads -> 200" "$(curl -s -o /dev/null -b "$V" -c "$V" -H "x-slate-share: $T" -w '%{http_code}' "$B/api/lessons/$L?first=1")"
ok "stranger cannot see code" "$(curl -s -b "$V" -H "x-slate-share: $T" "$B/api/lessons/$L" | grep -o '"code":null' | head -1)"
ok "stranger cannot write with token -> 404" "$(curl -s -o /dev/null -b "$V" -X PATCH -H "origin: $B" -H "x-slate-share: $T" -H 'content-type: application/json' -d '{}' -w '%{http_code}' "$B/api/lessons/$L")"
ok "shared page /l/token -> 200" "$(curl -s -o /dev/null -b "$V" -w '%{http_code}' "$B/l/$T")"
ok "shared-with-me lists it" "$(req "$V" GET /api/library | body | grep -o '"shared":\[{[^]]*' | grep -o '"id":"[^"]*"' | head -1)"
ok "stranger cannot revoke -> 404" "$(req "$V" DELETE /api/shares/$SID | code)"
ok "owner revokes -> 200" "$(req "$A" DELETE /api/shares/$SID | code)"
ok "revoked token -> 404" "$(curl -s -o /dev/null -b "$V" -H "x-slate-share: $T" -w '%{http_code}' "$B/api/lessons/$L")"
ok "shared-with-me drops it" "$(req "$V" GET /api/library | body | grep -o '"shared":\[[^]]*\]' | head -c 40)"

echo "collections"
C=$(req "$A" POST /api/collections '{"name":"Optimisation"}' | body | grep -o '"id":"c_[^"]*"' | cut -d'"' -f4)
ok "collection created" "$C"
ok "add lesson" "$(req "$A" POST /api/collections/$C/items "{\"type\":\"lesson\",\"id\":\"$L\"}" | code)"
ok "add lab" "$(req "$A" POST /api/collections/$C/items '{"type":"lab","id":"descent"}' | code)"
ok "stranger cannot add to it -> 404" "$(req "$V" POST /api/collections/$C/items '{"type":"lab","id":"sorting"}' | code)"
ok "stranger cannot add owner's lesson to own collection -> 404" "$(C2=$(req "$V" POST /api/collections '{"name":"Mine"}' | body | grep -o '"id":"c_[^"]*"' | cut -d'"' -f4); req "$V" POST /api/collections/$C2/items "{\"type\":\"lesson\",\"id\":\"$L\"}" | code)"
CT=$(req "$A" POST /api/collections/$C/shares '{"mode":"unlisted"}' | body | grep -o '"token":"[^"]*"' | head -1 | cut -d'"' -f4)
ok "shared collection page -> 200 with lesson link" "$(curl -s -b "$V" "$B/c/$CT" | grep -o 'href="/l/[^"]*"' | head -1)"

echo "practice (prediction, checked on the server)"
Q=$(req "$A" GET "/api/labs/descent/predict?seed=42" | body)
ok "question has no answer key" "$(echo "$Q" | grep -c '"answer"') answer fields"
R=$(req "$A" POST /api/labs/descent/predict '{"seed":42,"choice":0,"firstTry":true}' | body)
ok "verdict" "$(echo "$R" | grep -o '"correct":[a-z]*')"
ok "ledger concept" "$(req "$A" GET /api/practice | body | grep -o '"concept":"gradient-descent","domain":"ai","state":"[^"]*"')"

echo "sign out rotates identity"
ok "signout" "$(req "$A" POST /api/auth/signout | code)"
ok "after signout: lesson hidden -> 404" "$(req "$A" GET /api/lessons/$L | code)"
ok "sign back in" "$(req "$A" POST /api/auth/signin "{\"email\":\"$EMAIL\",\"password\":\"correct horse battery\"}" | code)"
ok "after signin: lesson visible again" "$(req "$A" GET /api/lessons/$L | code)"

echo "rate limit (auth: 10 per 15 min per client)"
last=""; for i in $(seq 1 12); do last=$(req "$X" POST /api/auth/signin '{"email":"nobody@example.com","password":"x"}' | code); done
ok "12th sign-in attempt" "$last"
rm -rf "$J"
