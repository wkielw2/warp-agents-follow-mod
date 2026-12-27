# Privacidad · Privacy

Política de privacidad del mod de Claude Code `agentes-activos`. Se aplica a todas sus versiones publicadas en este repositorio.

Esta política describe solo el plugin de Claude Code. El mod de Herdr de la carpeta `herdr/` es aparte: lee metadatos y el principio y la cola de las transcripciones en memoria, muestra en pantalla un resumen de la acción en curso de cada subagente (herramienta y nombre base del archivo; de un comando, solo el texto fijo «Ejecutando un comando»; sin rutas, comandos, descripciones de comandos, direcciones ni contenido); también salen en pantalla el tipo y la descripción de cada subagente y el nombre de la carpeta del proyecto (con el de la carpeta que la contiene si dos se llaman igual). En la granja lee también el registro de sesiones abiertas de Claude Code (`~/.claude*/sessions/<pid>.json`: se queda con el pid, el identificador, la carpeta, el estado y la hora de arranque; el archivo entra entero en memoria, hasta 64 KiB, e incluye un nombre de sesión que puede derivar de lo que escribes, que no se conserva ni se muestra; no abre las claves que hay al lado) y ejecuta `ps` para saber cuáles siguen abiertas. De cada sesión principal abierta salen en pantalla la carpeta del proyecto, el modelo, los tokens y el resumen de la acción. En su ventana de granja lee además el principio y la cola de las transcripciones de las sesiones principales recientes (no solo las de los subagentes), que contienen lo que escribes en Claude Code: de ellas solo conserva en memoria el estado del turno, el modelo, los tokens, la carpeta del proyecto, el mismo resumen de la acción en curso y los identificadores de las herramientas que ha usado (solo para contarlas en el huerto de la granja). No guarda ni envía nada, y se documenta en [herdr/README.md](herdr/README.md).

El uso de la suscripción en la granja sale del archivo `~/.claude*/agentes-uso.json` de cada perfil, que el mod solo lee. Lo escribe `herdr/statusline-uso.sh`, y solo si lo configuras como status line: contiene el porcentaje gastado y la hora de reinicio de las ventanas de 5 h y semanal y la hora del dato, con permisos solo para tu usuario. No sale del equipo.

*Privacy policy of the `agentes-activos` Claude Code mod: it reads only what it needs to draw the panel and the tab title, keeps it in memory, and sends nothing anywhere.*

*For reviewers: the only local data read beyond the agent list is the process list from `ps` (once per session, kept in memory, used only to find the session's own terminal path). The only thing written is the tab title, via `tee` to that local terminal. No network, MCP, telemetry or disk writes. See "For directory reviewers" in the README.*

## Qué datos lee

- **La lista de agentes de la sesión** que le da Claude Code: nombre, tipo, descripción, estado y tiempos de cada subagente. Sirve para dibujar el panel, el contador de la barra de estado y el título de la pestaña.
- **El modelo de IA con el que se lanza cada subagente** (por ejemplo `claude-opus-5-5`), que Claude Code devuelve al lanzarlo, porque la lista de agentes no lo trae. Solo se muestra en el panel y se descarta cuando Claude Code deja de listar al agente.
- **Los recuentos de tokens de cada respuesta del modelo a un subagente** (entrada, caché y salida), que Claude Code da al terminar cada petición. No lee el texto de la petición ni de la respuesta. Solo se muestra en el panel y se descarta cuando Claude Code deja de listar al agente.
- **Los agentes terminados que salen del panel** (más de 5 minutos o fuera de los 10 últimos) pero que Claude Code sigue listando se conservan ocultos en memoria, con los mismos datos, solo para que no reaparezcan; se olvidan cuando Claude Code los suelta o al cerrar la sesión.
- **La lista de procesos del sistema, una vez por sesión**, con `ps -A -ww -o pid= -o ppid= -o tty= -o command=`. Incluye la línea de comando completa de cada proceso, que puede contener datos de otros programas. Solo sirve para encontrar el terminal de la sesión: el mod reconoce la fila de su propio `ps` y sube por los procesos padre hasta el primer terminal.

## Qué hace con ellos

- Todo se queda **en memoria** mientras dura la sesión, también los recuentos de tokens, que viven solo en el estado de la sesión. El mod no guarda nada en disco, no escribe registros y no usa el almacén persistente de Claude Code. Además de los datos anteriores, guarda una marca booleana («el panel ya se abrió solo») en el estado de la sesión, que vive en memoria del host y sirve para no reabrir un panel cerrado al recargar el plugin.
- **No envía nada a ningún sitio**: no hace llamadas de red, no tiene servidores MCP, no recoge telemetría y no comparte datos con terceros, incluido su autor.
- Lo único que escribe es el **título de la pestaña** en el terminal de la propia sesión, con `tee /dev/<terminal>`. El título solo lleva el número de agentes en ejecución y sus nombres, limpios de caracteres de control.

## Qué código ejecuta

- Solo dos programas del sistema, `ps` y `tee`, con los argumentos fijos de arriba y sin ningún shell.
- No descarga ni ejecuta otro código, no lee variables de entorno ni credenciales, y no cambia permisos ni ajustes de Claude Code.

## Conservación

No conserva datos: al cerrar la sesión no queda nada del mod, salvo el título de la pestaña, que vuelve a «Claude Code».

Esto no incluye el mod de Herdr de `herdr/`: si activas su status line, `agentes-uso.json` queda en cada perfil hasta que lo borres.

## Contacto

Dudas o problemas: abre un issue en https://github.com/wkielw2/warp-agents-follow-mod/issues.
