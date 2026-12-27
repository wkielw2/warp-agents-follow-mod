# agentes-claude (mod de Herdr)

Pestaña «Agentes» para [Herdr](https://herdr.dev) que muestra los subagentes de Claude Code en ejecución de todas las sesiones, agrupados por sesión y en árbol, con estado, modelo, tokens y tiempo.

Es un mod de Herdr, **aparte** del plugin de Claude Code de la raíz del repositorio: Claude Code no lo carga y el plugin no lo usa.

## Instalar

Desde la raíz del repositorio:

```sh
bash herdr/install.sh
```

Copia las imágenes de `animales3d/` y `granja3d/` (`.png`), `animales.js`, `huerto.js`, `model.js`, `reader.js`, `main.js` y `mod.json` a `${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/agentes-claude/`. Es una copia, no un enlace, porque Herdr escribe archivos en las carpetas de los mods. Solo escribe los archivos que han cambiado, porque cada escritura recarga el mod, y no borra nada: las imágenes de versiones anteriores se quedan en la carpeta sin usarse (se pueden borrar a mano `animales/`, `paisaje/`, los `animales3d/<id>-NN.png` y sus variantes).

- Si la carpeta de destino ya tiene contenido y su `mod.json` no es el de «Agentes», el instalador falla sin tocar nada.
- No modifica `mods/agents` ni ningún otro mod.
- No borra las carpetas `animales/` y `paisaje/` que dejó una versión anterior en el destino: ya no se usan y se pueden borrar a mano.

## Abrir

- **Junto a la terminal:** paleta de Herdr, «Agentes junto a la terminal» (o `herdr-app do pane.split '{"direction":"right","mod":"agentes-claude"}'`). El ancho se ajusta arrastrando el borde.
- **En otra pantalla:** `bash herdr/ventana.sh` abre una segunda ventana de Herdr solo con el panel, con su propia carpeta (`~/.config/herdr-agentes`, o `HERDR_AGENTES_HOME`) y sin sonidos. Arrástrala al otro monitor. Para quitarla, ciérrala y borra esa carpeta.
- Como pestaña: paleta de Herdr, «Agentes de Claude Code».
- Desde la terminal: `herdr-app do tab.new '{"mod":"agentes-claude","name":"Agentes"}'`.

## Granja (solo en la ventana desacoplada)

La ventana que abre `bash herdr/ventana.sh` pide `props.granja` y muestra, bajo la cabecera, una granja en 3D (versión de día o de noche según el tema: cielo, lomas, hierba, granero, árbol, estanque, valla con puerta y estaciones de trabajo), visible aunque no haya agentes. El panel junto a la terminal y la pestaña «Agentes» no cambian.

- **Ventana ancha (desde 1012 px):** la granja a la izquierda, con todo el alto, y la lista a la derecha (380 px, disposición estrecha y desplazamiento propio). Flechas, Inicio y Fin mueven la lista.
- **Ventana estrecha:** la granja arriba, cerca del 58 % del alto (menos en ventanas bajas, hasta un mínimo de 180 px, para dejar sitio a la lista), y la lista debajo.

Hay un animal por agente (tres ejecutores, tres abejas), con el número de su fila. El nombre completo está en el texto emergente.

| Tipo | Animal | Zona | Trabajo |
| --- | --- | --- | --- |
| planificador | pulpo | agua | lleva conchas en el estanque |
| ejecutor | abeja | aire | de la colmena a las flores, donde recoge polen |
| revisor | búho | aire | de su poste, junto a los papeles, al montón de papeles |
| tester | cerdo | tierra | hocica en las balas de paja |
| documentador | mono | tierra | lleva libros a la caseta |
| depurador | ardilla | tierra | caza bichos junto a las huellas |
| disenador | pavo real | tierra | pinta en el caballete |
| security-test | tortuga | agua | patrulla la orilla |
| Explore | perro (sabueso) | tierra | busca un hueso por toda la granja haciendo agujeros |
| general-purpose | caballo | tierra | acarrea paja al granero |
| otros | conejo, pollito, pingüino | tierra (pingüino: agua) | pasean o nadan |

- **Herramienta y objeto:** el pavo, el cerdo, el caballo y la abeja solo trabajan en el extremo que tiene su objeto, con la herramienta sobre él. Dos del mismo tipo lo comparten, uno por cada lado; a partir del tercero aparece otro objeto igual (una sola copia: como mucho cuatro trabajan a la vez). Los sitios de descanso no se ponen bajo el caballete de copia.
- **El perro:** sigue un recorrido propio y repetible por el suelo libre (sin meterse en el estanque ni atravesar objetos), se para y cava. Los agujeros duran 12 s, se desvanecen y nunca hay más de 12 a la vista. Al terminar aparece su hueso.
- **Granjero:** representa una sesión principal de Claude Code abierta en una terminal (ver «Sesión principal»). Se queda en la granja mientras la sesión siga abierta: trabaja en su huerto cuando ella trabaja y, cuando no, duerme en una cama; solo sale por la puerta al cerrarla. Hay como mucho 4 (`MAX_FARMERS`), cada uno con su color de camisa y cinta del sombrero (rojo, blanco con cinta verde, morado y naranja con cinta azul). Fuera de la cama lleva, como los animales, un bocadillo con la herramienta en curso o la última; tumbado, no. Despierto está en su parcela y siembra, riega o cava según cómo vaya el cultivo, también mientras su sesión espera a sus subagentes. Al pasar el ratón dice «Sesión principal», la carpeta del proyecto, qué hace, los tokens de contexto y, si trabaja, la acción en curso. No cuenta como subagente, no tiene número y su contexto no suma al silo. Con más de 4 sesiones abiertas tienen granjero primero las que trabajan, así que puede faltar alguna dormida.
- **Casa de los granjeros:** en la esquina delantera izquierda, sin tejado y con 4 camas; los demás objetos, el cartel «+N», la puerta de la valla y las rutas le dejan sitio. Quien no trabaja camina hasta la puerta, entra y se tumba en su cama, tapado con una manta de su color. Encima, un cartel dice cuántas sesiones están durmiendo, también las que no tienen granjero por pasar de 4. Al volver a trabajar, el granjero regresa a su parcela.
- **Huerto:** 4 parcelas, una por granjero, en un hueco libre del suelo (no mueve ningún objeto; si dos por dos no cabe, van en fila o en columna). No quita sitios de descanso a los animales: los que caen sobre él se reparten los últimos (con animales pequeños, los que ya existen en tamaño grande conservan su turno). La zanahoria crece con las acciones de la tarea (cada herramienta que usa la sesión principal), no con el tiempo ni con su avance real, que Claude Code no publica: semillas, brote con 5 acciones, hojas con 15 y madura con 30 (`STAGES` en `huerto.js`); madura, el granjero la riega y la cuida por turnos. Las herramientas que usan los subagentes no cuentan, y para contarlas el mod solo conserva en memoria sus identificadores. Al terminar la tarea, o cuando la sesión se queda esperándote, la cosecha, la lleva a la puerta del granero y desde allí va a la cama. Si la sesión vuelve a trabajar mientras la lleva, primero la entrega. Al reabrir la ventana a mitad de una tarea solo se cuentan las acciones que quedan en el tramo de transcripción que se lee.
- **Contexto:** junto al objeto de su trabajo, cada agente tiene un montón quieto de lo que produce (miel, lienzo, huesos, bellotas, conchas, pergaminos, libros, cesta, refuerzos, heno, zanahorias, grano o peces), en tres tamaños según los tokens de contexto de su último paso (no el gasto acumulado): menos de 50 000, de 50 000 a 120 000 y más de 120 000 (`PRODUCT_LIMITS`). Sin dato de tokens no hay producto. Desde 150 000 (`HIGH_CONTEXT`) lleva un aviso «!» junto a la cabeza; es una cifra fija porque el límite de cada modelo no se conoce con seguridad. El cuadro del primer pavo está siempre en el caballete de la granja; los de los demás van junto a él, cada uno en su propio caballete pequeño. Cada montón ocupa su sitio sin tapar objetos ni otros montones y no se mueve aunque otros lleguen o se vayan; al colocarse esquiva, si hay sitio, los objetos de copia, el sitio de quien trabaja y el de quien descansa (los pergaminos del búho quedan en el lado de la mesa donde trabaja); al pasar el ratón dice de quién es. La cifra exacta también sale al pasar el ratón por el animal y por los tokens de la lista.
- **Objetos:** ninguno tapa a otro; si en una ventana estrecha no caben en su sitio, se apartan al hueco libre más cercano.
- **Silo:** junto al granero suma el contexto de los agentes que hay en la granja (no es gasto). Se ve vacío por debajo de un tercio de 500 000 (`SILO_CAPACITY`), a un tercio, a dos tercios y lleno desde 500 000.
- **Profundidad:** los animales pasan por delante o por detrás de los objetos según dónde pisan; la abeja en vuelo pasa por delante del silo y del granero.
- **Animaciones:** cada animal camina (vuela o nada) y hace un gesto propio de su tarea al llegar a los extremos de su recorrido (el pavo, el cerdo, el caballo y la abeja, solo en el que tiene su objeto); celebra al terminar y duerme tumbado o posado.
- **Entrada y salida (2,5 s):** los de tierra usan la puerta de la valla, la abeja y el búho llegan y se van volando, y los acuáticos asoman y se sumergen. Al terminar celebran 1,5 s antes de salir; los detenidos salen sin celebrar. Los que ya estaban al abrir la ventana aparecen colocados y los ya terminados no aparecen (siguen en «TERMINADOS»).
- **Estados:** en ejecución recorre su trabajo; sin actividad duerme (respira y suben «z») en su sitio de descanso. Cada etiqueta lleva icono, número y, si no está en ejecución, el estado. Si la granja se congela (pausa o fallo de lectura), el búho baja al suelo y se posa en una rama.
- **Bocadillo:** sobre cada animal en ejecución se resume la herramienta en curso (o la última): «Leyendo x.js», «Editando x.js», «Ejecutando un comando» (texto fijo: ni el comando ni su descripción), «Buscando en el código», «Consultando la web», «Lanzando un ayudante» o «Usando <herramienta>». Solo el nombre base de los archivos; nunca rutas, comandos, contenido, patrones ni direcciones. Si taparía un animal, una etiqueta o un objeto de estación, se ve solo en el texto emergente.
- **Muchos agentes:** animales pequeños y, si no caben, un cartel «+N». Hay como mucho 24 sitios por zona (tierra y agua), 16 montones y 4 carriles de trabajo por tipo (3 para los búhos); el resto espera en su sitio de descanso. Los perros comparten 4 recorridos desfasados. Con menos de 320 px de alto la granja se oculta.
- **Aspecto:** si hay dos pollitos a la vez, uno es crema con gorra azul; cada agente conserva el suyo. «Sin actividad» se marca en ámbar, no en rojo.
- **«Pausar» / «Reanudar»** (o la tecla `p`) congela la granja, también las entradas y salidas; los agentes lanzados durante la pausa entran al reanudar. Un fallo de lectura tampoco mueve ni expulsa a nadie.
- Se anima sin tener el foco y se detiene con la ventana no visible. Las imágenes pueden tardar unos segundos en aparecer la primera vez. Con la ventana no visible (por ejemplo, con la pantalla bloqueada) tampoco se leen los agentes.

Los granjeros añaden 3 imágenes cada uno (12 como mucho), más las de las parcelas, y, medido con 10 agentes y 3 granjeros antes de tener casa, unas 0,1 ms por redibujo; la diferencia de CPU con 3 granjeros y transcripciones de prueba de pocas líneas queda dentro del ruido de la medida (27-31 % de un núcleo con y sin ellos). El primer redibujo de una granja de 3032×2160 con 60 agentes pasa de unos 27 ms a unos 34. Leer una transcripción principal real cuesta, sin JIT, alrededor de 1 ms por cada 256 KiB (8 ms como máximo en las medidas con 2 MiB; un archivo manipulado a propósito podría tardar segundos), fuera del redibujo y solo cuando cambia.

**Coste:** la animación redibuja la ventana unas 10 veces por segundo (una de cada tres si en pantalla solo hay animales dormidos o agujeros; en pausa o con fallo de lectura, ninguna por animación) y Herdr desliza cada animal, etiqueta y bocadillo entre un redibujo y el siguiente (120 ms). Medido en un Mac M4 con la ventana visible (1470×841) y 10 agentes en ejecución: alrededor del 39 % de un núcleo y 310 MB (`phys_footprint`), con picos de 370 MB al capturar la ventana. Ese deslizamiento es la mayor parte del coste: sin él la CPU baja a un 16 % y el movimiento va a saltos (`GLIDE_MS` en `animales.js`). Con la ventana tapada o no visible no se anima. El uso de la suscripción no añade coste medible: comparado con la versión anterior en las mismas condiciones, en una segunda medida (10 agentes, 8 de ellos en ejecución) ambas dan un 28-30 %, y sin agentes un 2,6-2,8 %.

Herdr solo conserva alrededor de 130 imágenes que no estén en pantalla y las demás reaparecen en blanco durante un instante; por eso cada animal usa dos hojas y no un archivo por fotograma. Además, Herdr interrumpe un `render` que pase de unos 50 ms: el cálculo de sitios está acotado y `tests/budget.test.js` y `tests/main.test.js` lo vigilan. Cada programa de lectura tiene 2 s de plazo y una lectura deja de lanzar programas a los 8 s.

Todas las imágenes son propias: se modelan y renderizan con [Blender](https://www.blender.org) (probado con 5.3.1) a partir del código de `tools/`, sin modelos ni texturas de terceros. Para regenerarlas:

```sh
blender --background --factory-startup --python-exit-code 1 \
  --python herdr/tools/render3d.py -- herdr/agentes-claude
```

Tarda unos minutos. Con `--solo dog,pig` (ids de animales u objetos) renderiza solo eso; úsalo también para completar el paisaje si Blender se cierra a mitad, algo visto una vez en la caché de Metal. Los fotogramas se renderizan en una carpeta temporal y se empaquetan en las hojas (`tools/granja3d/hojas.py`). `--muestra` genera cinco poses grandes de cada animal (cuatro de cada granjero, que no celebra) y `tools/granja3d/hoja.py` las junta en una hoja de contactos. Con `--solo productos` (modelos en `tools/granja3d/productos.py`) genera en `granja3d/` los montones de cada función en tres niveles, el silo (`silo-0` vacío a `silo-3` lleno) y el cuadro `lienzo-N`, que se dibuja en la misma caja que el caballete.

## Sesión principal (solo en la granja)

Cada sesión abierta tiene una fila «Sesión principal» en la lista, bajo su proyecto, con el modelo y los tokens de contexto, también si no ha lanzado subagentes.

**Abierta o cerrada** se sabe por el registro de sesiones de Claude Code (`~/.claude*/sessions/<pid>.json`): cuenta la que es interactiva y cuyo proceso sigue vivo (comprobado con `ps`) y, si la entrada anota su hora de arranque, empezó a esa hora. Las ejecuciones no interactivas no tienen granjero. El granjero es de la terminal: con `/clear` o al retomar otra conversación sigue siendo el mismo.

**Despierto o dormido:** trabaja si el registro la da por ocupada (`busy`) o tiene subagentes en ejecución, y duerme si la da por libre (`idle`). Con cualquier otro estado, o sin registro, se decide con la cola de su transcripción (`~/.claude*/projects/<proyecto>/<sesión>.jsonl`):

- **Turno abierto:** la última señal es un mensaje tuyo, de otro agente o de una tarea, el resultado de una herramienta o una respuesta que pide una. Lo cierran la respuesta final, las marcas de fin de turno de Claude Code, una interrupción, un error de la API o la salida de un comando local.
- **Esperándote:** con `AskUserQuestion` o `ExitPlanMode` sin responder, duerme.
- **Abandonado:** un turno abierto sin escrituras deja de contar a los 5 minutos esperando al modelo (`MAIN_MODEL_IDLE_MS`) o a los 11 con una herramienta en curso (`TOOL_IDLE_MS`).
- **Margen:** al cerrarse el turno espera 8 s (`MAIN_LINGER_MS`) antes de dormirse.

Sin ningún registro de sesiones legible (versiones antiguas de Claude Code) solo hay granjero mientras la transcripción dice que la sesión trabaja. Si algún perfil sí tiene registro, solo cuentan las sesiones anotadas; una carpeta `sessions/` que sea un enlace simbólico no se recorre.

## Uso de la suscripción (solo en la granja)

La granja muestra el uso de 5 horas y semanal de la suscripción de Claude Code.

| Objeto | Qué indica |
| --- | --- |
| Manzanas del árbol | Semana: 10 manzanas son el 100 %. Cae al suelo una por cada 10 % gastado completo (con animación cuando sube) y vuelven al árbol al reiniciarse. |
| Abrevadero | 5 horas: el agua que queda, en 5 niveles (lleno a vacío). |
| Sol o luna (según el tema) | Tiempo de la ventana de 5 horas: cruza el cielo del granero al árbol. |
| Línea sobre la lista | Ambos porcentajes y cuándo se reinicia cada uno (con menos de 380 px de ancho, solo los porcentajes: las horas quedan en el texto emergente). Desde el 80 % (`HIGH_USAGE`) dice «⚠ Uso alto». |

Al pasar el ratón por el árbol, el abrevadero, el astro o la línea se ve el porcentaje exacto, el reinicio, la hora del último dato y el detalle por perfil. Con varios perfiles se toma, en cada ventana, el de mayor uso. Una ventana cuyo reinicio ya ha pasado cuenta como 0 % (astro al principio). Sin datos se ven las 10 manzanas en el árbol, no hay abrevadero, el astro no se mueve y la línea dice «Uso: sin datos».

### Activarlo

Claude Code solo da estas cifras a su status line (suscripciones de claude.ai, tras la primera respuesta). `statusline-uso.sh` las guarda y no imprime nada; necesita `jq`. Escribe en `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/agentes-uso.json`; el mod solo lo busca en `~/.claude` y `~/.claude-*`, así que no verá un perfil situado en otra ruta. En el `settings.json` de cada perfil:

```json
{ "statusLine": { "type": "command", "command": "bash '/ruta/al/repositorio/herdr/statusline-uso.sh'" } }
```

Si ya usas una status line, pásale a este script la misma entrada desde la tuya. El dato solo se actualiza mientras Claude Code responde en alguna sesión: mira la hora del último dato.

## Actualizar

Vuelve a ejecutar `bash herdr/install.sh` tras cambiar el código. Herdr recarga las copias abiertas al guardar archivos del mod, pero la copia instalada solo cambia con el instalador.

## Desinstalar

Cierra la pestaña «Agentes» y borra la carpeta `${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/agentes-claude`.

Si activaste el uso de la suscripción, quita además `statusline-uso.sh` de tu status line y borra `agentes-uso.json` de cada perfil (`~/.claude*/`): no se borra solo.

## Qué lee y qué ejecuta

- **Lee** los metadatos (`agent-*.meta.json`) y la cola de las transcripciones (`agent-*.jsonl`) de `~/.claude*/projects/*/*/subagents/`. De cada archivo de metadatos lee como mucho 64 KiB (uno mayor cuenta como dato incompleto); de cada transcripción, como mucho los primeros 2 MiB (normalmente 256 KiB) y los últimos 2 MiB; todo se queda en memoria y no escribe nada.
- **Lee** además, en la ventana de la granja, las transcripciones de las sesiones principales (`~/.claude*/projects/*/*.jsonl`): solo las 8 más recientes escritas en los últimos 65 minutos; de cada una, los primeros 64 KiB hasta encontrar la carpeta del proyecto y, cuando cambia, los últimos 256 KiB (2 MiB si ahí no hay ningún turno). En memoria queda solo el estado del turno, el modelo, los tokens, la carpeta, el resumen de la acción y los identificadores de las acciones (para el huerto).
- **Lee** además, en la ventana de la granja, el registro de sesiones abiertas (`~/.claude*/sessions/<pid>.json`, hasta 64 KiB cada uno y solo cuando cambia): se queda con el pid, el identificador de sesión, la carpeta, el estado y la hora de arranque. El archivo entra entero en memoria e incluye un nombre de sesión que puede derivar de lo que escribes; el mod no lo conserva ni lo muestra. No abre los archivos `.key` que hay al lado.
- **Lee** además, en la ventana de la granja, `~/.claude*/agentes-uso.json` (porcentaje gastado y hora de reinicio de las ventanas de 5 h y semanal, y hora del dato), cada 10 s como mucho. Lo escribe `statusline-uso.sh`; se descarta si pasa de 4 KiB, no es JSON o los valores están fuera de rango.
- **Ejecuta** `/usr/bin/find`, `/usr/bin/stat`, `/usr/bin/head`, `/usr/bin/tail` y, en la granja, `/usr/bin/env` para lanzar `/bin/ps` con la hora en UTC; los argumentos son fijos, salvo rutas e identificadores de proceso, y sin shell.
- **No hace** llamadas de red, no lee variables de entorno ni credenciales (tampoco las claves del registro de sesiones), no guarda descripciones ni transcripciones, y no envía nada. En la granja muestra además un resumen de la acción en curso de cada agente y de cada sesión principal, obtenido de esas colas.

Las descripciones y transcripciones pueden contener información confidencial: no compartas capturas de la ventana sin revisarlas (`herdr-app shot` captura toda la ventana).

## Tests

Desde la raíz del repositorio (Node 22 o posterior, sin dependencias):

```sh
node --test --test-concurrency=1 'herdr/tests/*.test.js'
```

Los tests usan datos sintéticos. Para probar la pestaña con datos de demostración:

```sh
node herdr/tools/demo.mjs <dir> base     # también: extremo, vacio, granja, vida (entradas y salidas)
```

`<dir>` no debe existir o debe estar vacío. El script escribe solo datos inventados con fechas actuales.

## Estructura

- `agentes-claude/model.js`: lógica pura (parseo, estados, árbol, formatos).
- `agentes-claude/animales.js`: lógica pura de la granja (animal, números, sitios, recorridos, entradas y salidas).
- `agentes-claude/animales3d/`: de cada granjero, `farmer.png` (andar y azada), `farmer-end.png` (solo la pose dormida) y `farmer-huerto.png` (sembrar, regar, cosechar y llevar la zanahoria, 12 × 8), y lo mismo con `farmerb`, `farmerc` y `farmerd`; por animal, `<id>.png` (andar y trabajar, 12 columnas × 4 filas) y `<id>-end.png` (celebrar y dormir, 8 × 2; en la del búho, además, posado en la columna 8), en celdas de 148 px con fotogramas de 144; las filas impares miran a la derecha. Además, las cargas.
- `agentes-claude/granja3d/`: objetos, terreno y cielo, de día y de noche.
- `tools/render3d.py`: genera todas las imágenes con Blender; los modelos están en `tools/granja3d/`.
- `agentes-claude/huerto.js`: lógica pura de lo que hace un granjero (cultivo, cosecha, entrega y cama).
- `agentes-claude/reader.js`: lectura de disco con caché y límite de procesos.
- `agentes-claude/main.js`: la vista de Herdr.
- `agentes-claude/mod.json`: manifiesto (título, paleta).
- `tests/`, `tools/demo.mjs`: tests y datos de demostración.
- `install.sh`: instalador.
- `ventana.sh`: ventana aparte.

## Limitaciones conocidas

- Solo macOS: la lectura usa `stat -f` de BSD y `ventana.sh` abre la app con `open`.
- El formato de `subagents/`, el de las transcripciones principales y el del registro de sesiones son internos de Claude Code y pueden cambiar.
- Una herramienta que espera tu permiso no se distingue de una en curso en la cola de la transcripción: manda el estado del registro.
- Una sesión abierta que lleva más de 65 minutos sin escribir, o que queda fuera de las 8 transcripciones más recientes, sigue con su granjero, pero sin modelo ni tokens.
- Un agente que termina sin dejar marca (p. ej. cancelado de forma brusca) sigue visible, como «sin actividad», hasta 65 minutos sin escrituras.
- No muestra «falló» ni permite saltar a la sesión. La herramienta en uso solo aparece resumida, en la granja: en el bocadillo y en el texto emergente del animal.
