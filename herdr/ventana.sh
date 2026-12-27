#!/bin/bash
# Abre una ventana de Herdr aparte que solo muestra el panel «Agentes», para otra pantalla.
set -euo pipefail

home="${HERDR_AGENTES_HOME:-$HOME/.config/herdr-agentes}"
here="$(cd "$(dirname "$0")" && pwd)"

HERDR_APP_HOME="$home" bash "$here/install.sh"
mkdir -p "$home/layouts"
# Solo la primera vez: sin pantalla de bienvenida ni sonidos repetidos.
[[ -e "$home/shared.json" ]] || printf '%s\n' '{"frame.welcomed":"finished"}' > "$home/shared.json"
[[ -e "$home/settings.json" ]] || printf '%s\n' '{"sounds":{"enabled":false}}' > "$home/settings.json"
printf '%s\n' '{ "id": "root", "type": "column", "title": "Agentes", "children": [ { "id": "agentes", "type": "block", "content": { "mod": "agentes-claude", "props": { "granja": true } } } ] }' > "$home/layouts/agentes.json"

if ! HERDR_APP_HOME="$home" herdr-app status >/dev/null 2>&1; then
  open -n -a Herdr --env HERDR_APP_HOME="$home"
  for _ in $(seq 1 50); do
    HERDR_APP_HOME="$home" herdr-app status >/dev/null 2>&1 && break
    sleep 0.2
  done
fi

HERDR_APP_HOME="$home" herdr-app do layout.switch '{"name":"agentes"}' >/dev/null
