#!/usr/bin/env bash
# Smoke test against a running server. Makes no model calls. Exits non-zero if any check fails.
#
#   B=http://localhost:3000 bash scripts/smoke.sh           full: accounts, ownership, sharing, revocation,
#                                                           CSRF, collections, labs, practice, gallery/remix
#   SAFE=1 B=https://slate.eivora.app bash scripts/smoke.sh read-only checks for production (creates nothing)
B=${B:-http://localhost:3100}
SAFE=${SAFE:-0}
J=$(mktemp -d)
A="$J/a.txt"; V="$J/v.txt"; X="$J/x.txt"
FAILED=0; PASSED=0
trap 'rm -rf "$J"' EXIT

# ok <name> <actual> [<expected: extended regex the whole value must match>]
ok() {
  local name=$1 actual=$2 want=${3:-}
  if [ -z "$want" ] || [[ "$actual" =~ ^($want)$ ]]; then
    printf "  %-62s %s\n" "$name" "$actual"; PASSED=$((PASSED + 1))
  else
    printf "  %-62s %s   <-- FAIL (want %s)\n" "$name" "$actual" "$want"; FAILED=$((FAILED + 1))
  fi
}
req() { # jar method path [json]
  local jar=$1 m=$2 p=$3 d=${4:-}
  if [ -n "$d" ]; then curl -s -b "$jar" -c "$jar" -X "$m" -H "content-type: application/json" -H "origin: $B" -d "$d" -w "\n%{http_code}" "$B$p"
  else curl -s -b "$jar" -c "$jar" -X "$m" -H "origin: $B" -w "\n%{http_code}" "$B$p"; fi
}
code() { tail -n1; }
body() { sed '$d'; }
status() { curl -s -o /dev/null -b "$1" -c "$1" -w '%{http_code}' "$B$2"; }
finish() {
  echo
  echo "passed: $PASSED  failed: $FAILED"
  [ "$FAILED" -eq 0 ]
  exit $?
}

echo "health"
ok "GET /api/health" "$(curl -s "$B/api/health")" '\{"ok":true\}'
ok "GET /api/health?deep=1 (renderer reachable)" "$(curl -s "$B/api/health?deep=1" | grep -o '"renderer":{"ok":[a-z]*')" '"renderer":\{"ok":true'

echo "pages"
for p in / /app /app/trace /app/lab /app/lab/descent /app/lab/sorting /app/lab/search /app/lab/expressions /app/studio /app/practice /app/progress /app/teach /demo /join /app/collections /app/shared /app/settings /privacy /gallery /sitemap.xml /robots.txt; do
  ok "GET $p" "$(status "$A" "$p")" 200
done
ok "GET /c/<unknown token>" "$(status "$A" /c/nonexistenttoken0000000)" '200|404'
ok "GET /app/explore (moved)" "$(curl -s -o /dev/null -w '%{http_code}' "$B/app/explore")" '30[178]'
ok "security headers: nosniff" "$(curl -sI "$B/" | grep -ic '^x-content-type-options: nosniff')" 1
ok "session (anonymous)" "$(req "$A" GET /api/auth/session | code)" 200
ok "gallery API" "$(req "$A" GET '/api/gallery?q=gradient' | code)" 200
ok "gallery remix with unknown token -> 404" "$(req "$A" POST /api/gallery/nonexistenttoken0000000/remix '{}' | code)" 404

echo "csrf"
ok "cross-site POST (Sec-Fetch-Site) -> 403" "$(curl -s -o /dev/null -b "$A" -X POST -H 'sec-fetch-site: cross-site' -H 'content-type: application/json' -d '{"name":"x"}' -w '%{http_code}' "$B/api/collections")" 403
ok "foreign Origin POST -> 403" "$(curl -s -o /dev/null -b "$A" -X POST -H 'origin: https://evil.example' -H 'content-type: application/json' -d '{"name":"x"}' -w '%{http_code}' "$B/api/collections")" 403

[ "$SAFE" = 1 ] && finish

echo "accounts"
EMAIL="smoke$RANDOM$RANDOM@example.com"
ok "signup weak password -> 400" "$(req "$A" POST /api/auth/signup "{\"email\":\"$EMAIL\",\"password\":\"short\"}" | code)" 400
ok "signup -> 201" "$(req "$A" POST /api/auth/signup "{\"email\":\"$EMAIL\",\"password\":\"correct horse battery\",\"name\":\"Smoke\"}" | code)" 201
ok "session shows user" "$(req "$A" GET /api/auth/session | body | grep -o '"email":"[^"]*"')" "\"email\":\"$EMAIL\""
ok "duplicate signup -> 409" "$(req "$X" POST /api/auth/signup "{\"email\":\"$EMAIL\",\"password\":\"correct horse battery\"}" | code)" 409
ok "wrong password -> 401" "$(req "$X" POST /api/auth/signin "{\"email\":\"$EMAIL\",\"password\":\"nope nope nope\"}" | code)" 401

echo "lab -> lesson (no model call), sharing, revocation"
L=$(req "$A" POST /api/labs/descent/lesson '{}' | body | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
ok "lesson from lab" "$L" '[A-Za-z0-9_-]{12}'
ok "owner reads lesson (status)" "$(req "$A" GET /api/lessons/$L | body | grep -o '"status":"[^"]*"' | head -1)" '"status":"planned"'
ok "lesson has the interactive descent scene" "$(req "$A" GET /api/lessons/$L | body | grep -o '"kind":"descent"' | head -1)" '"kind":"descent"'
ok "stranger reads lesson -> 404" "$(req "$V" GET /api/lessons/$L | code)" 404
S=$(req "$A" POST /api/lessons/$L/shares '{"mode":"unlisted","expiresInDays":7}' | body)
T=$(echo "$S" | grep -o '"token":"[^"]*"' | head -1 | cut -d'"' -f4); SID=$(echo "$S" | grep -o '"id":"sh_[^"]*"' | head -1 | cut -d'"' -f4)
ok "share link created" "$SID" 'sh_.+'
ok "stranger with token reads -> 200" "$(curl -s -o /dev/null -b "$V" -c "$V" -H "x-slate-share: $T" -w '%{http_code}' "$B/api/lessons/$L?first=1")" 200
ok "stranger cannot see code" "$(curl -s -b "$V" -H "x-slate-share: $T" "$B/api/lessons/$L" | grep -o '"code":null' | head -1)" '"code":null'
ok "stranger cannot write with token -> 404" "$(curl -s -o /dev/null -b "$V" -X PATCH -H "origin: $B" -H "x-slate-share: $T" -H 'content-type: application/json' -d '{}' -w '%{http_code}' "$B/api/lessons/$L")" 404
ok "shared page /l/token -> 200" "$(curl -s -o /dev/null -b "$V" -w '%{http_code}' "$B/l/$T")" 200
ok "shared-with-me lists it" "$(req "$V" GET /api/library | body | grep -o '"shared":\[{[^]]*' | grep -o '"id":"[^"]*"' | head -1)" "\"id\":\"$L\""
ok "unlisted lesson is not in the gallery" "$(req "$V" GET /api/gallery | body | grep -c "$L")" 0
ok "stranger cannot revoke -> 404" "$(req "$V" DELETE /api/shares/$SID | code)" 404
ok "owner revokes -> 200" "$(req "$A" DELETE /api/shares/$SID | code)" 200
ok "revoked token -> 404" "$(curl -s -o /dev/null -b "$V" -H "x-slate-share: $T" -w '%{http_code}' "$B/api/lessons/$L")" 404
ok "revoked link cannot be remixed -> 404" "$(req "$V" POST /api/gallery/$T/remix '{}' | code)" 404
ok "shared-with-me drops it" "$(req "$V" GET /api/library | body | grep -o '"shared":\[[^]]*\]' | head -c 40)" '"shared":\[\]'

echo "gallery + remix"
PT=$(req "$A" POST /api/lessons/$L/shares '{"mode":"public"}' | body | grep -o '"token":"[^"]*"' | head -1 | cut -d'"' -f4)
ok "public share created" "$PT" '[A-Za-z0-9_-]{22}'
ok "public lesson is in the gallery" "$(req "$V" GET /api/gallery | body | grep -o "\"token\":\"$PT\"")" "\"token\":\"$PT\""
ok "gallery search finds it" "$(req "$V" GET '/api/gallery?q=gradient' | body | grep -o "\"token\":\"$PT\"" | head -1)" "\"token\":\"$PT\""
R2=$(req "$V" POST /api/gallery/$PT/remix '{}')
RL=$(echo "$R2" | body | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
ok "remix -> 201" "$(echo "$R2" | code)" 201
ok "remix is a new lesson owned by the remixer" "$(req "$V" GET /api/lessons/$RL | code)" 200
ok "remix starts as an editable storyboard" "$(req "$V" GET /api/lessons/$RL | body | grep -o '"status":"[^"]*"' | head -1)" '"status":"planned"'
ok "remix credits its source" "$(req "$V" GET /api/lessons/$RL | body | grep -o '"remixOf":{"token":"[^"]*"' | head -1)" "\"remixOf\":\\{\"token\":\"$PT\""
ok "source owner does not own the remix -> 404" "$(req "$A" GET /api/lessons/$RL | code)" 404
ok "gallery counts the remix" "$(req "$V" GET /api/gallery | body | grep -o "\"token\":\"$PT\"[^}]*\"remixes\":[0-9]*" | grep -o '"remixes":[0-9]*')" '"remixes":1'

echo "collections"
C=$(req "$A" POST /api/collections '{"name":"Optimisation"}' | body | grep -o '"id":"c_[^"]*"' | cut -d'"' -f4)
ok "collection created" "$C" 'c_.+'
ok "add lesson" "$(req "$A" POST /api/collections/$C/items "{\"type\":\"lesson\",\"id\":\"$L\"}" | code)" '20[01]'
ok "add lab" "$(req "$A" POST /api/collections/$C/items '{"type":"lab","id":"descent"}' | code)" '20[01]'
ok "stranger cannot add to it -> 404" "$(req "$V" POST /api/collections/$C/items '{"type":"lab","id":"sorting"}' | code)" 404
ok "stranger cannot add owner's lesson to own collection -> 404" "$(C2=$(req "$V" POST /api/collections '{"name":"Mine"}' | body | grep -o '"id":"c_[^"]*"' | cut -d'"' -f4); req "$V" POST /api/collections/$C2/items "{\"type\":\"lesson\",\"id\":\"$L\"}" | code)" 404
CT=$(req "$A" POST /api/collections/$C/shares '{"mode":"unlisted"}' | body | grep -o '"token":"[^"]*"' | head -1 | cut -d'"' -f4)
ok "shared collection page -> 200 with lesson link" "$(curl -s -b "$V" "$B/c/$CT" | grep -o 'href="/l/[^"]*"' | head -1)" 'href="/l/[^"]+"'

echo "practice (prediction, checked on the server)"
Q=$(req "$A" GET "/api/labs/descent/predict?seed=42" | body)
ok "question has no answer key" "$(echo "$Q" | grep -c '"answer"') answer fields" '0 answer fields'
R=$(req "$A" POST /api/labs/descent/predict '{"seed":42,"choice":0,"firstTry":true}' | body)
ok "verdict" "$(echo "$R" | grep -o '"correct":[a-z]*' | head -1)" '"correct":(true|false)'
ok "ledger concept" "$(req "$A" GET /api/practice | body | grep -o '"concept":"gradient-descent","domain":"ai","state":"[^"]*"' | head -1)" '"concept":"gradient-descent".*'

echo "classroom"
CL=$(req "$A" POST /api/classes '{"name":"Smoke class","skill":"expand-square"}' | body | grep -o '"id":"cl_[^"]*"' | cut -d'"' -f4)
ok "class created" "$CL" 'cl_.+'
ok "class suggests a first warm-up" "$(req "$A" GET /api/classes/$CL | body | grep -o '"reason":"[^"]*"')" '"reason":"start"'
ok "a problem Slate can't check -> 400" "$(req "$A" POST /api/warmups "{\"classId\":\"$CL\",\"problem\":\"Integrate x\"}" | code)" 400
W=$(req "$A" POST /api/warmups "{\"classId\":\"$CL\",\"problem\":\"Expand (x + 3)^2\"}" | body | grep -o '"id":"w_[^"]*"' | cut -d'"' -f4)
JC=$(req "$A" GET /api/warmups/$W | body | grep -o '"code":"[^"]*"' | cut -d'"' -f4)
ok "warm-up has a join code" "$JC" '[A-Z0-9]{6}'
ok "unknown code -> 404" "$(req "$V" GET /api/join/ZZZZZZ | code)" 404
ok "student joins" "$(req "$V" POST /api/join/$JC '{"nickname":"Smoky Otter"}' | code)" 200
ok "student answers; result hidden until the reveal" "$(req "$V" POST /api/join/$JC '{"round":1,"attempt":"x^2 + 9"}' | body | grep -o '"result":null')" '"result":null'
ok "board hides the groups while answering" "$(req "$A" GET /api/warmups/$W | body | grep -o '"answered":1,"first":null')" '"answered":1,"first":null'
ok "student cannot open the board -> 404" "$(req "$V" GET /api/warmups/$W | code)" 404
ok "student cannot move the class on -> 404" "$(req "$V" PATCH /api/warmups/$W '{"from":"answer"}' | code)" 404
RV=$(req "$A" PATCH /api/warmups/$W '{"from":"answer"}' | body)
ok "reveal names the mistake" "$(echo "$RV" | grep -o '"key":"missing-cross-term"' | head -1)" '"key":"missing-cross-term"'
ok "board never carries a nickname" "$(echo "$RV" | grep -c 'Smoky') nicknames" '0 nicknames'
ok "round is closed after the reveal -> 409" "$(req "$V" POST /api/join/$JC '{"round":1,"attempt":"x^2 + 6x + 9"}' | code)" 409
req "$A" PATCH /api/warmups/$W '{"from":"reveal"}' > /dev/null
ok "student retries" "$(req "$V" POST /api/join/$JC '{"round":2,"attempt":"x^2 + 1"}' | body | grep -o '"kind":"[a-z]*"' | tail -1)" '"kind":"[a-z]+"'
ok "results suggest the next warm-up" "$(req "$A" PATCH /api/warmups/$W '{"from":"retry"}' | body | grep -o '"phase":"done"')" '"phase":"done"'
ok "code stops working at the end -> 404" "$(req "$X" GET /api/join/$JC | code)" 404
ok "private report has the nickname" "$(req "$A" GET "/api/warmups/$W?report=1" | body | grep -o 'Smoky Otter' | head -1)" 'Smoky Otter'
ok "class deleted" "$(req "$A" DELETE /api/classes/$CL | code)" 200

echo "sign out rotates identity"
ok "signout" "$(req "$A" POST /api/auth/signout | code)" 200
ok "after signout: lesson hidden -> 404" "$(req "$A" GET /api/lessons/$L | code)" 404
ok "sign back in" "$(req "$A" POST /api/auth/signin "{\"email\":\"$EMAIL\",\"password\":\"correct horse battery\"}" | code)" 200
ok "after signin: lesson visible again" "$(req "$A" GET /api/lessons/$L | code)" 200

echo "rate limit (auth: 10 per 15 min per client)"
last=""; for i in $(seq 1 12); do last=$(req "$X" POST /api/auth/signin '{"email":"nobody@example.com","password":"x"}' | code); done
ok "12th sign-in attempt" "$last" 429

finish
