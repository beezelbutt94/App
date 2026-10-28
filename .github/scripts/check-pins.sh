#!/usr/bin/env bash
# Checks that the live certificate chain of each pinned host still contains a pinned key, and that the pin
# set does not expire within 60 days. The app's pins are in android/app/src/main/res/xml/network_security_config.xml;
# a CA change at Vercel must be caught here, before the app stops reaching its API.
set -euo pipefail

CONFIG="${1:-android/app/src/main/res/xml/network_security_config.xml}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

spki() { openssl x509 -in "$1" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64; }

mapfile -t pins < <(grep -o '<pin digest="SHA-256">[^<]*' "$CONFIG" | sed 's/.*>//')
mapfile -t hosts < <(grep -o '<domain[^>]*>[^<]*</domain>' "$CONFIG" | sed 's/<[^>]*>//g')
expiration="$(grep -o 'expiration="[0-9-]*"' "$CONFIG" | head -1 | cut -d'"' -f2)"
[ "${#pins[@]}" -ge 2 ] || { echo "::error::fewer than two pins in $CONFIG"; exit 1; }

if [ -n "$expiration" ]; then
  days=$(( ( $(date -d "$expiration" +%s) - $(date +%s) ) / 86400 ))
  echo "pin set expires $expiration ($days days)"
  [ "$days" -ge 60 ] || { echo "::error::the pin set expires in $days days; move pin-set expiration a year ahead and release"; exit 1; }
fi

status=0
for host in "${hosts[@]}"; do
  echo | openssl s_client -connect "$host:443" -servername "$host" -showcerts 2>/dev/null \
    | awk -v dir="$work" '/BEGIN CERTIFICATE/{n++} n{print > (dir "/" n ".pem")}'
  certs=("$work"/*.pem)
  [ -s "${certs[0]}" ] || { echo "::error::no certificate from $host"; status=1; continue; }
  # The server sends the leaf and intermediates; the root (what we pin) comes from the trust store.
  top="${certs[-1]}"
  root="/etc/ssl/certs/$(openssl x509 -in "$top" -noout -issuer_hash).0"
  [ -f "$root" ] && certs+=("$root")
  found=""
  for cert in "${certs[@]}"; do
    key="$(spki "$cert")"
    echo "$host: $(openssl x509 -in "$cert" -noout -subject) $key"
    for pin in "${pins[@]}"; do [ "$key" = "$pin" ] && found="$key"; done
  done
  if [ -n "$found" ]; then
    echo "$host: chain matches pin $found"
  else
    echo "::error::$host serves no pinned key; update the pins in $CONFIG before releasing"
    status=1
  fi
  rm -f "$work"/*.pem
done
exit "$status"
