#!/usr/bin/env bash
# Copia el mod «agentes-claude» al directorio de mods de Herdr.
# Uso: bash herdr/install.sh   (HERDR_APP_HOME permite otro directorio base)
set -euo pipefail

readonly MOD_NAME="agentes-claude"
# main.js va después de sus módulos e imágenes: Herdr recarga al guardar cada archivo.
readonly MOD_FILES=(animales.js huerto.js model.js reader.js main.js mod.json)
readonly ASSETS_DIR="animales3d"
readonly SCENERY_DIR="granja3d"
readonly TITLE_PATTERN='"title"[[:space:]]*:[[:space:]]*"Agentes"'

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source_dir="$script_dir/$MOD_NAME"
herdr_home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
target_dir="$herdr_home/mods/$MOD_NAME"

is_owned_mod() {
  grep -Eq "$TITLE_PATTERN" "$1/mod.json" 2>/dev/null
}

check_target_is_ours() {
  if [ -z "$(ls -A "$target_dir" 2>/dev/null)" ]; then
    return 0
  fi
  if is_owned_mod "$target_dir"; then
    return 0
  fi
  echo "Error: $target_dir ya tiene contenido y su mod.json no es el de «Agentes»." >&2
  echo "No se ha modificado nada. Revisa o mueve esa carpeta y vuelve a ejecutar." >&2
  exit 1
}

# En una instalación nueva mod.json va lo primero: si se corta, la carpeta se reconoce como propia.
claim_target() {
  mkdir -p "$target_dir"
  [ -e "$target_dir/mod.json" ] || cp -f "$source_dir/mod.json" "$target_dir/mod.json"
}

# Herdr recarga el mod por cada archivo que se escribe: solo se copia lo que ha cambiado.
copy_changed() {
  cmp -s "$1" "$2" || cp -f "$1" "$2"
}

copy_assets() {
  for folder in "$ASSETS_DIR" "$SCENERY_DIR"; do
    mkdir -p "$target_dir/$folder"
    for file in "$source_dir/$folder"/*.png; do
      copy_changed "$file" "$target_dir/$folder/${file##*/}"
    done
  done
}

copy_mod_files() {
  for file in "${MOD_FILES[@]}"; do
    copy_changed "$source_dir/$file" "$target_dir/$file"
  done
}

check_target_is_ours
claim_target
copy_assets
copy_mod_files
echo "Mod instalado en $target_dir"
echo "Ábrelo desde la paleta de Herdr: «Agentes de Claude Code»."
