#!/bin/bash
# Guarda el uso de 5 h y semanal que Claude Code pasa a la status line, para que lo lea el mod.
# Solo porcentajes y hora de reinicio. No imprime nada.
umask 077
dir="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
dest="$dir/agentes-uso.json"
# Solo ventanas completas y numéricas, venga de donde venga el dato.
windows='def windows: (if type == "object" then . else {} end)
  | with_entries(select((.key == "five_hour" or .key == "seven_day")
      and ((.value.used_percentage? | type) == "number") and ((.value.resets_at? | type) == "number")
      and .value.used_percentage >= 0 and .value.used_percentage <= 100
      and .value.resets_at > 0 and .value.resets_at < now + (if .key == "five_hour" then 21600 else 691200 end))
    | .value |= {used_percentage, resets_at});'
data=$(jq -c "$windows"' .rate_limits | windows
  | if . == {} then empty else . + {updated_at: (now | floor)} end' 2>/dev/null)
[[ -n $data && -d $dir ]] || exit 0
[[ -e $dest && ! -f $dest ]] && exit 0
# Una ventana que deja de llegar (al reiniciarse) conserva su último valor, ya caducado.
previous=$(head -c 4097 "$dest" 2>/dev/null)
(( ${#previous} <= 4096 )) || previous=
previous=$(printf '%s' "$previous" | jq -cs "$windows"' if length == 1 then .[0] | windows + ({updated_at} | with_entries(select(.value | type == "number"))) else {} end' 2>/dev/null)
[[ -n $previous ]] || previous='{}'
tmp=$(mktemp "$dir/.agentes-uso.XXXXXX") || exit 0
# Dentro de una ventana el uso solo sube: una sesión parada que repinta cifras viejas no las pisa.
jq -cn --argjson previous "$previous" --argjson data "$data" '
  def older($old): .resets_at < $old.resets_at
    or (.resets_at == $old.resets_at and .used_percentage < $old.used_percentage);
  reduce ($data | del(.updated_at) | to_entries[]) as $window ($previous;
    if (.[$window.key] as $old | $old != null and ($window.value | older($old))) then .
    else .[$window.key] = $window.value | .updated_at = $data.updated_at end)
' > "$tmp" && mv -f "$tmp" "$dest" || rm -f "$tmp"
