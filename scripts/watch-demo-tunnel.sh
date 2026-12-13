#!/bin/bash
set -u
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

client="$1"
container=play-judges-fx
domain=igraem-4556
port=4303
process_pattern='(^|/)fxtunnel http 4303 --domain igraem-4556 --no-inspect$'
failures=0

healthy() {
  local body
  body="$(curl --noproxy '*' -fsS --max-time 4 "$1")" &&
    [[ "$body" == '{"ok":true}' ]]
}

log() {
  printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

start_tunnel() {
  log "Подключаем $domain.fxtun.ru"
  "$client" http "$port" --domain "$domain" --no-inspect > >(
    sed -E -l 's#(/team/)[^ ]+#\1…#g;s#\?[^ ]+#?…#g'
  ) 2>&1 &
}

while :; do
  if ! healthy "http://127.0.0.1:$port/healthz"; then
    # Keep rooms in memory whenever the game container is already running.
    if [[ "$(docker inspect --format '{{.State.Running}}' "$container" 2>/dev/null)" == false ]]; then
      docker start "$container" >/dev/null 2>&1
    fi
    failures=0
  elif healthy "https://$domain.fxtun.ru/healthz"; then
    if (( failures )); then log 'Публичный адрес снова отвечает'; fi
    failures=0
  elif ! pgrep -f "$process_pattern" >/dev/null; then
    start_tunnel
    failures=0
  else
    (( failures += 1 ))
    if (( failures >= 3 )); then
      log 'Три проверки подряд не прошли. Перезапускаем туннель.'
      pkill -TERM -f "$process_pattern" 2>/dev/null || true
      # Wait for the previous client to release the reserved subdomain.
      for attempt in 1 2 3 4 5; do
        if ! pgrep -f "$process_pattern" >/dev/null; then break; fi
        sleep 1
      done
      if ! pgrep -f "$process_pattern" >/dev/null; then start_tunnel; fi
      failures=0
    fi
  fi
  sleep 8
done
