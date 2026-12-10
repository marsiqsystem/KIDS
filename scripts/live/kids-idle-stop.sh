#!/usr/bin/env bash
#
# Put the class server away for the night once nothing needs it.
#
# Installed on the CLASS SERVER, not run from the repo. Cron runs it every ten
# minutes (/etc/cron.d/kids-idle-stop):
#
#   */10 * * * * root /opt/kids/kids-idle-stop.sh
#
# The server is rented by the hour and Vultr bills a stopped server like a
# running one, so "away" means destroyed. It comes back each morning from a
# snapshot on the same reserved IP (src/lib/live/class-server.ts). This script
# never holds the Vultr key: it asks the app, signed with KIDS_JITSI_SECRET,
# exactly as kids-finalize.sh does for recordings.
#
# It acts only when ALL of these hold, and treats anything it cannot read as
# "busy" — a server left on costs a few rupees, a destroyed recording is gone:
#
#   - it is evening or night in Kolkata (19:00–08:00),
#   - the box has been up 45 minutes or more,
#   - Jibri is IDLE (not recording),
#   - the videobridge has no conference,
#   - no recording is waiting to reach Drive (an .mp4 left in /srv/recordings
#     that is not marked .no-class) and kids-finalize is not running,
#   - all of the above for three checks in a row (30 minutes),
#   - and then the APP agrees: no class open, none still to come today.
#
# Before going it takes a fresh snapshot if the last one is a week old, if the
# TLS certificate was renewed since, or if /etc/kids/snapshot-wanted exists
# (touch it after changing anything on this box). Otherwise every change made
# today dies with the server tonight.
#
# Settings: /etc/kids/recording.env (KIDS_APP_URL, KIDS_JITSI_SECRET)
# Log:      /var/log/kids-idle-stop.log
set -uo pipefail

LOG=/var/log/kids-idle-stop.log
STATE=/run/kids-idle-count        # /run is emptied at boot: a restored box starts at zero
STAMP=/etc/kids/snapshot-stamp    # inside the snapshot, so it says when THAT snapshot was taken
WANTED=/etc/kids/snapshot-wanted
ROOT=/srv/recordings
NEEDED=3

# shellcheck disable=SC1091
source /etc/kids/recording.env

say() { echo "$(date '+%F %T') $*" >> "$LOG"; }
busy() { say "busy: $*"; echo 0 > "$STATE"; exit 0; }

# One run at a time: a snapshot wait can outlast the ten-minute cron.
exec 9>/run/kids-idle-stop.lock
flock -n 9 || exit 0

call() {
  local body=$1 ts sig out code
  ts=$(date +%s)
  sig=$(printf '%s.%s' "$ts" "$body" | openssl dgst -sha256 -hmac "$KIDS_JITSI_SECRET" -hex | awk '{print $NF}')
  out=$(mktemp)
  code=$(curl -sS -o "$out" -w '%{http_code}' -X POST "$KIDS_APP_URL/api/live/server" \
    -H 'content-type: application/json' \
    -H "x-kids-timestamp: $ts" \
    -H "x-kids-signature: $sig" \
    --max-time 60 --data "$body")
  cat "$out"
  rm -f "$out"
  [[ $code == 2* ]]
}

# --- is it the time of day? ------------------------------------------------
hour=$(TZ=Asia/Kolkata date +%H)
if (( 10#$hour >= 8 && 10#$hour < 19 )); then echo 0 > "$STATE"; exit 0; fi

# --- is the box idle? ------------------------------------------------------
up=$(awk '{print int($1)}' /proc/uptime)
(( up >= 45 * 60 )) || busy "up only $((up / 60)) min"

jibri=$(curl -s --max-time 5 http://127.0.0.1:2222/jibri/api/v1.0/health | jq -r '.status.busyStatus // empty')
[[ $jibri == IDLE ]] || busy "jibri '${jibri:-no answer}'"

confs=$(curl -s --max-time 5 http://127.0.0.1:8080/colibri/stats | jq -r '.conferences // empty')
if [[ -z $confs ]]; then
  confs=$(curl -s --max-time 5 http://127.0.0.1:8080/debug | jq -r '(.conferences // {}) | length' 2>/dev/null)
fi
[[ $confs == 0 ]] || busy "videobridge conferences '${confs:-no answer}'"

pgrep -f '/opt/kids/kids-finalize.sh' > /dev/null && busy "kids-finalize running"
waiting=0
while IFS= read -r mp4; do
  [[ -f $mp4.no-class ]] || waiting=$((waiting + 1))
done < <(find "$ROOT" -name '*.mp4' -size +0 2>/dev/null)
(( waiting == 0 )) || busy "$waiting recording(s) not yet in Drive"

count=$(( $(cat "$STATE" 2>/dev/null || echo 0) + 1 ))
echo "$count" > "$STATE"
(( count >= NEEDED )) || { say "idle $count/$NEEDED"; exit 0; }

# --- a fresh snapshot, if this box has anything the last one lacks ----------
cert=$(find /opt/acmesh/.acme.sh -name 'fullchain.cer' -newer "$STAMP" 2>/dev/null | head -1)
age_days=$(( ( $(date +%s) - $(stat -c %Y "$STAMP" 2>/dev/null || echo 0) ) / 86400 ))
if [[ -n $cert || -f $WANTED || ! -f $STAMP || $age_days -ge 7 ]]; then
  say "snapshot: cert='${cert}' wanted=$([[ -f $WANTED ]] && echo yes || echo no) age=${age_days}d"
  # Stamp and flag BEFORE the snapshot, so the snapshot carries them.
  touch "$STAMP"; rm -f "$WANTED"; sync
  if ! reply=$(call '{"action":"snapshot"}'); then
    say "snapshot refused: $reply"; touch "$WANTED"; exit 0
  fi
  id=$(jq -r '.id // empty' <<<"$reply")
  [[ -n $id ]] || { say "snapshot gave no id: $reply"; touch "$WANTED"; exit 0; }
  status=pending
  for _ in $(seq 1 90); do
    sleep 60
    status=$(call "$(jq -cn --arg i "$id" '{action:"snapshot-status",id:$i}')" | jq -r '.status // empty')
    [[ $status == complete ]] && break
  done
  if [[ $status != complete ]]; then
    say "snapshot $id not complete after 90 min ($status); staying up"
    touch "$WANTED"; exit 0
  fi
  say "snapshot $id complete"
fi

# --- go -------------------------------------------------------------------
if reply=$(call '{"action":"destroy"}'); then
  say "destroy accepted: $reply"
else
  say "destroy refused: $reply"
  echo 0 > "$STATE"
fi
