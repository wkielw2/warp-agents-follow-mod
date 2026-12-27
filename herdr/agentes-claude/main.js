// The «Agentes» pane: the subagents of every Claude Code session, read only.
import { View, div, image } from "gpui-kit";
import { v_flex, h_flex, Button, ScrollHandle } from "gpui-base";
import { checking, exec, home, nextCommand, panes, props as modProps, settings, spaces, theme, window } from "herdr";
import { exists, readdir } from "fs/promises";
import {
  MAX_INDENT, accessibleName, astroShare, buildView, fallenApples, formatElapsed, formatTokens, isUsageHigh, layoutFor,
  modelLabel, pickMains, troughLevel, usageLine, usageOf, usageTooltip,
} from "./model.js";
import { LOST_READ_MS, createReader } from "./reader.js";
import {
  CELLS,
  FLAT_STATIONS,
  FOOTING,
  HOUSE,
  wayToBarn,
  wayToBed,
  barnDoor,
  FRONT_FENCE,
  GLIDE_MS,
  HOLE_MS,
  LIST_WIDTH,
  capHoles,
  farmerScale,
  FARMER_LOOKS,
  contextTotal,
  formatExact,
  holesOf,
  isContextHigh,
  isContinuous,
  isPerched,
  productLevel,
  productOfAnimal,
  productSpots,
  siloLevel,
  SILO_CAPACITY,
  MOVE_MS,
  agentKey,
  animalFor,
  applePlaces,
  assignNumbers,
  assignVariants,
  assignPlaces,
  astroSpot,
  farmLayout,
  orchardOf,
  frameFor,
  habitatOf,
  hasLane,
  hillsOf,
  isCovered,
  spriteFor,
  SHEET,
  isListAside,
  labelSpots,
  bubbleSpots,
  gateOf,
  idleColor,
  isDarkColor,
  phaseAt,
  pickVisible,
  poseFor,
  sceneOf,
  sceneryFor,
  sleepMotion,
  slotsOf,
  spriteFrame,
  stationsOf,
  travelSpot,
  troughSpot,
  troupeOf,
  updateLife,
  workMotion,
} from "./animales.js";
import { doingOf, settled, stageOf, stepFarmer } from "./huerto.js";

const MOD_NAME = "agentes-claude";
const REFRESH_MS = 1000;
// With only sleepers and fading holes on screen, one tick out of this many is enough.
const CALM_TICKS = 3;
// The board over the house with the sleeping sessions.
const HOUSE_BOARD = { width: 104, height: 20, gap: 2 };
// Past this many the farm only clutters, and laying them out no longer fits in a render.
const MAX_PILES = 16;
// The status line writes the usage at its own pace: there is no need to look every second.
const USAGE_EVERY_MS = 10000;
const APPLE_FALL_MS = 700;
const SPINNER_FRAMES = ["◐", "◓", "◑", "◒"];
const STATUS_ICONS = { idle: "◔", done: "✓", stopped: "■" };

const TEXT_SIZE = 13;
const SMALL_TEXT_SIZE = 11;
const COUNT_TEXT_SIZE = 26;
const PAGE_MARGIN = 16;
const LINE_HEIGHT = 28;
const ICON_WIDTH = 18;
const GUIDE_WIDTH = 18;
const HALF_GUIDE_WIDTH = 9;
// Where the vertical guide runs inside its cell; the same for full and half cells.
const GUIDE_OFFSET = 4;
const MODEL_TAG_MAX_WIDTH = 150;
const NUMBER_WIDTH = 28;
// Stands for the main session among the agents of its session, whose ids are never this.
const MAIN_ID = "principal";
const IMAGE_DIR = `mods/${MOD_NAME}/animales3d`;
const SCENERY_DIR = `mods/${MOD_NAME}/granja3d`;
// Sizes of the rendered pictures: tiles repeat, everything keeps its proportions.
const FENCE_RATIO = 576 / 60;
const BACK_FENCE = { height: 30, overlap: 10 };
const HILLS_RATIO = 1024 / 192;
const GROUND_TILE = { width: 768, height: 576 };
const GATE_PICTURE = { width: 1.2, ratio: 192 / 112 };
const POST = { width: 18, height: 36, step: 52, rail: 4 };
const WOOD = { dia: "#b98a55", noche: "#5e4638" };
const CLOUD_RATIO = 2;
// Where the clouds (or stars) float, as fractions of the width and of the sky.
const CLOUDS = [{ x: 0.16, y: 0.08, size: 0.55 }, { x: 0.4, y: 0.3, size: 0.4 }, { x: 0.8, y: 0.12, size: 0.48 }];
const SCENE_RADIUS = 10;
// Around each picture: the size of its marks and of the shadow under it.
const SPRITES = {
  big: { caption: 17, shadow: 46, mark: 6, sleepText: 13 },
  small: { caption: 17, shadow: 20, mark: 4, sleepText: 9 },
};
// How much a sleeper swells with each breath and sinks into the grass.
const BREATH_SWELL = 0.06;
const SLEEP_SINK = 3;
// Where each carried load goes, as fractions of the picture, seen facing left.
const LOAD_SPOTS = {
  bee: { x: 0.54, y: 0.72, side: 0.22 },
  horse: { x: 0.46, y: 0.19, side: 0.28 },
  octopus: { x: 0.04, y: 0.56, side: 0.3 },
};
// Where the water cuts each swimmer, as a fraction of its picture.
const WATERLINE = { octopus: 0.83, turtle: 0.8, penguin: 0.84 };
// Water over the lower part of a swimmer, and the ring that spreads from it.
const SUBMERGED = { width: 0.94, height: 0.3, rise: 0.17 };
const RIPPLE_MS = 1600;
// Drops thrown around a swimmer that comes up or dives, as fractions of the picture.
const DROPS = [[0.05, 0.6], [0.2, 0.35], [0.8, 0.32], [0.95, 0.58]];
// The farm redraws on its own: the list, the costly part, only when the data changes.
const farmSources = new Map();
let nextFarmId = 0;
// Where the «z» rises from and how far, as fractions of the picture.
const LETTER_PATH = { x: 0.72, y: 0.4, drift: 0.2, climb: 0.55 };
const SHADOW_HEIGHT = 10;
const POSE_OPACITY = { stopped: 0.45 };
// The shape of the picture of the easel.
const EASEL_RATIO = 0.8;
// Where the center of the mark of a high context goes on each animal, as fractions of its frame,
// measured on its sheets. Awake it is given looking left; a sleeper never turns.
const HIGH_MARK = {
  bee: { awake: [0.44, 0.16], asleep: [0.54, 0.3] },
  chick: { awake: [0.5, 0.52], asleep: [0.44, 0.42] },
  dog: { awake: [0.8, 0.46], asleep: [0.68, 0.48] },
  horse: { awake: [0.44, 0.41], asleep: [0.68, 0.46] },
  monkey: { awake: [0.5, 0.27], asleep: [0.44, 0.41] },
  octopus: { awake: [0.56, 0.21], asleep: [0.52, 0.3] },
  owl: { awake: [0.24, 0.14], asleep: [0.3, 0.11] },
  peacock: { awake: [0.64, 0.4], asleep: [0.6, 0.42] },
  penguin: { awake: [0.46, 0.4], asleep: [0.52, 0.32] },
  pig: { awake: [0.68, 0.45], asleep: [0.68, 0.35] },
  rabbit: { awake: [0.4, 0.39], asleep: [0.64, 0.57] },
  squirrel: { awake: [0.68, 0.26], asleep: [0.68, 0.48] },
  turtle: { awake: [0.68, 0.41], asleep: [0.68, 0.51] },
};
// Where each picture of the ground meets it.
const HOLE = {
  ratio: 128 / 80,
  mouthY: 0.7,
  left: { item: "agujero-izq", x: 0.61 },
  right: { item: "agujero", x: 0.39 },
};
const BONE = { share: 0.34, ahead: 0.42, ratio: 64 / 40, foot: 0.95 };
const STALE_OPACITY = 0.55;
// Where the sparks of each frame sit, as fractions of the picture.
const SPARKS = [
  [[0, 0.15], [0.9, 0.05], [0.05, 0.7], [0.92, 0.55]],
  [[0.12, 0], [0.75, 0.1], [0, 0.4], [0.9, 0.8]],
];
const FARM_WORDS = { idle: "sin actividad", done: "terminado", stopped: "detenido" };

const TEXTS = {
  running: "en ejecución",
  ended: "TERMINADOS",
  mainSession: "Sesión principal",
  working: "trabajando",
  supervising: "supervisando",
  stopping: "sesión cerrada",
  sleeping: "durmiendo",
  empty: "Sin agentes en ejecución. Aparecerán aquí al lanzarse desde cualquier sesión.",
  loading: "Leyendo agentes…",
  readError:
    "No se pueden leer las sesiones de Claude Code. Comprueba que existe la carpeta ~/.claude/projects y que Herdr tiene permiso para leerla.",
  retry: "Reintentar",
  stopped: "detenido",
  tokensHelp: "Tokens de la última petición al modelo (entrada, caché y salida)",
  farm: "GRANJA",
  pause: "Pausar",
  resume: "Reanudar",
  pauseHelp: "Pausar animación",
  resumeHelp: "Reanudar animación",
};

const counted = (count, one, many) => (count === 1 ? `1 ${one}` : `${count} ${many}`);

const isEnded = agent => agent.status === "done" || agent.status === "stopped";

const elapsedOf = (agent, now) => {
  const end = isEnded(agent) ? agent.endedAt : now;

  return agent.startedAt === null || end === null ? null : formatElapsed(end - agent.startedAt);
};

// Stale data is drawn in the secondary color, never with opacity.
const paletteOf = isStale => {
  const t = theme();
  const tone = color => (isStale ? t.muted : color);

  return {
    background: t.background,
    raised: t.raised,
    border: t.border,
    muted: t.muted,
    text: tone(t.foreground),
    accent: tone(t.accent),
    warning: tone(idleColor(isDarkColor(t.background))),
    success: tone(t.done),
  };
};

// Tokens and times line up in a monospaced font, the closest thing to tabular figures.
const monoText = () => {
  const family = settings().font_family;

  return div().when(typeof family === "string", el => el.font_family(family));
};

const truncated = (id, text, color) =>
  div().id(id).min_w(0).truncate().text_color(color).tooltip(text).child(text);

const guideLine = color => div().absolute().left(GUIDE_OFFSET).bg(color);

// One 3 character step of the tree (`│  `, `├─ `, `└─ `, blank) drawn with lines.
const guideCell = (step, { width, color }) => {
  const [glyph] = step;
  const middle = LINE_HEIGHT / 2;

  return div()
    .relative()
    .w(width)
    .flex_none()
    .when(glyph === "│" || glyph === "├", el => el.child(guideLine(color).top(0).w(1).h_full()))
    .when(glyph === "└", el => el.child(guideLine(color).top(0).w(1).h(middle)))
    .when(glyph === "├" || glyph === "└", el =>
      el.child(guideLine(color).top(middle).w(width - GUIDE_OFFSET - 1).h(1)));
};

const stepsOf = guide => guide.match(/.{1,3}/g) ?? [];

const modelTag = (id, model, color, palette) => {
  const label = modelLabel(model);

  return div()
    .id(id)
    .flex_none()
    .max_w(MODEL_TAG_MAX_WIDTH)
    .truncate()
    .px(6)
    .rounded(5)
    .border(1)
    .border_color(palette.border)
    .bg(palette.raised)
    .text_size(SMALL_TEXT_SIZE)
    .text_color(color)
    .tooltip(label)
    .child(label);
};

const statusIcon = (id, status, palette) => {
  const box = h_flex().w(ICON_WIDTH).flex_none().items_center();
  if (status === "running") {
    return box.child(div().id(id).text_color(palette.accent).frames(SPINNER_FRAMES, REFRESH_MS));
  }
  const color = { idle: palette.warning, done: palette.success, stopped: palette.muted }[status];

  return box.child(div().text_color(color).child(STATUS_ICONS[status]));
};

const statusWord = (agent, now, palette) => {
  if (agent.status === "stopped") return div().flex_none().text_color(palette.muted).child(TEXTS.stopped);
  if (agent.status !== "idle" || agent.lastTs === null) return null;

  return div().flex_none().text_color(palette.warning).child(`sin actividad ${formatElapsed(now - agent.lastTs)}`);
};

const metrics = (id, agent, { now, layout, palette }) => {
  const elapsed = elapsedOf(agent, now);
  const tokens = layout.showTokens && agent.tokens !== undefined ? formatTokens(agent.tokens) : null;
  const color = agent.status === "running" ? palette.accent : palette.muted;
  if (elapsed === null && tokens === null) return null;

  return h_flex()
    .flex_none()
    .gap(6)
    .items_center()
    .text_color(color)
    .when(tokens !== null, el => el.child(monoText().id(id).tooltip(`${formatExact(agent.tokens)} · ${TEXTS.tokensHelp}`).child(tokens)))
    .when(tokens !== null && elapsed !== null, el => el.child(div().child("·")))
    .when(elapsed !== null, el => el.child(monoText().child(elapsed)));
};

// The number ties a row to its animal; an empty one keeps the detail line aligned.
const numberCell = (number, color) =>
  h_flex().w(NUMBER_WIDTH).flex_none().items_center().justify_end().pr(6).text_color(color)
    .when(number !== "", el => el.child(monoText().text_size(SMALL_TEXT_SIZE).child(String(number))));

const rowName = (agent, now, number) =>
  number ? `${number}, ${accessibleName(agent, now)}` : accessibleName(agent, now);

const agentRow = (line, context) => {
  const { now, layout, palette } = context;
  const { agent, level } = line;
  const key = `ag-${agent.sessionId}-${agent.id}`;
  const number = context.numberOf(agent);
  const isDimmed = agent.status !== "running";
  const hasModel = Boolean(agent.model);
  const hasModelBelow = hasModel && layout.modelOnSecondLine;
  const word = statusWord(agent, now, palette);
  // On a narrow pane the state words would squeeze the name, so they move down.
  const isWordBelow = word !== null && layout.modelOnSecondLine;
  const hasDetail = isWordBelow || hasModelBelow || agent.description !== "";
  const cell = { width: layout.halfIndent ? HALF_GUIDE_WIDTH : GUIDE_WIDTH, color: palette.muted };
  const detailSteps = stepsOf(line.detailGuide);
  const tag = () => modelTag(`${key}-model`, agent.model, isDimmed ? palette.muted : palette.accent, palette);

  const title = h_flex()
    .flex_1()
    .min_w(0)
    .h_full()
    .gap(8)
    .items_center()
    .child(truncated(`${key}-name`, agent.type, isDimmed ? palette.muted : palette.text).font_semibold())
    .when(hasModel && !layout.modelOnSecondLine, el => el.child(tag()))
    .when(level > MAX_INDENT, el => el.child(div().flex_none().text_color(palette.muted).child(`nivel ${level}`)))
    .child(div().flex_1());
  const figures = metrics(`${key}-tokens`, agent, context);

  const head = h_flex()
    .h(LINE_HEIGHT)
    .items_stretch()
    .when(number !== null, el => el.child(numberCell(number, palette.muted)))
    .children(stepsOf(line.guide).map(step => guideCell(step, cell)))
    .child(statusIcon(`${key}-icon`, agent.status, palette))
    .child(title
      .when(word !== null && !isWordBelow, el => el.child(word))
      .when(figures !== null, el => el.child(figures)));

  // The last step of the detail guide sits under the icon, so it keeps the icon's width.
  const detail = () =>
    h_flex()
      .items_stretch()
      .when(number !== null, el => el.child(numberCell("", palette.muted)))
      .children(detailSteps.map((step, index) =>
        guideCell(step, index === detailSteps.length - 1 ? { ...cell, width: ICON_WIDTH } : cell)))
      .child(h_flex().flex_1().min_w(0).pb(8).gap(8).items_center()
        .when(isWordBelow, el => el.child(word))
        .when(hasModelBelow, el => el.child(tag()))
        .when(agent.description !== "", el =>
          el.child(truncated(`${key}-description`, agent.description, palette.muted).flex_1())));

  return v_flex()
    .id(key)
    .w_full()
    .flex_none()
    .px(PAGE_MARGIN)
    .role("list_item")
    .accessibility_label(rowName(agent, now, number))
    .child(head)
    .when(hasDetail, el => el.child(detail()));
};

// The session that launches the subagents: it has a row of its own and no number.
const mainRow = (main, { layout, palette, numberOf }) => {
  const key = `main-${main.sessionId}`
  const tokens = main.tokens === undefined ? null : formatTokens(main.tokens)

  return h_flex()
    .id(key)
    .w_full()
    .flex_none()
    .px(PAGE_MARGIN)
    .h(LINE_HEIGHT)
    .gap(8)
    .items_center()
    .role("list_item")
    .accessibility_label([TEXTS.mainSession, main.project, main.model && modelLabel(main.model), main.isAsleep && TEXTS.sleeping]
      .filter(Boolean).join(", "))
    .when(numberOf({ sessionId: main.sessionId, id: MAIN_ID }) !== null, el => el.child(numberCell("", palette.muted).mr(-8)))
    .child(statusIcon(`${key}-icon`, main.isAsleep ? "idle" : "running", palette).mr(-8))
    .child(h_flex().flex_1().min_w(0).gap(8).items_center()
      .child(truncated(`${key}-name`, TEXTS.mainSession, palette.text).font_semibold())
      .when(Boolean(main.model) && !layout.modelOnSecondLine, el =>
        el.child(modelTag(`${key}-model`, main.model, palette.accent, palette))))
    .when(tokens !== null, el => el.child(monoText().id(`${key}-tokens`).flex_none().text_color(palette.accent)
      .tooltip(`${formatExact(main.tokens)} · ${TEXTS.tokensHelp}`).child(tokens)));
};

const groupHeader = (group, index, palette) => {
  const key = `group-${group.sessionId}`;

  return h_flex()
    .id(key)
    .w_full()
    .flex_none()
    .px(PAGE_MARGIN)
    .mt(index === 0 ? 8 : PAGE_MARGIN)
    .h(LINE_HEIGHT)
    .gap(8)
    .items_center()
    .child(truncated(`${key}-project`, group.project, palette.text).font_semibold())
    .child(monoText().flex_none().text_size(SMALL_TEXT_SIZE).text_color(palette.muted).child(group.shortId))
    .child(div().flex_1())
    .child(div()
      .flex_none()
      .text_size(SMALL_TEXT_SIZE)
      .text_color(group.activeCount > 0 ? palette.accent : palette.muted)
      .child(counted(group.activeCount, "activo", "activos")));
};

const endedHeader = palette =>
  div()
    .w_full()
    .flex_none()
    .mt(PAGE_MARGIN)
    .px(PAGE_MARGIN)
    .child(div()
      .w_full()
      .pt(8)
      .pb(4)
      .border_t(1)
      .border_color(palette.border)
      .text_size(SMALL_TEXT_SIZE)
      .font_semibold()
      .text_color(palette.muted)
      .child(TEXTS.ended));

const endedRow = (agent, context) => {
  const { now, layout, palette } = context;
  const key = `end-${agent.sessionId}-${agent.id}`;
  const number = context.numberOf(agent);
  const isNarrow = !layout.showTokens;
  const word = statusWord(agent, now, palette);
  const figures = metrics(`${key}-tokens`, agent, context);

  return h_flex()
    .id(key)
    .w_full()
    .flex_none()
    .px(PAGE_MARGIN)
    .h(LINE_HEIGHT)
    .gap(8)
    .items_center()
    .role("list_item")
    .accessibility_label(rowName(agent, now, number))
    .when(number !== null, el => el.child(numberCell(number, palette.muted).mr(-8)))
    .child(statusIcon(`${key}-icon`, agent.status, palette).mr(-8))
    .child(h_flex().flex_1().min_w(0).gap(8).items_center()
      .child(truncated(`${key}-name`, agent.type, palette.muted))
      .when(!isNarrow, el =>
        el.child(truncated(`${key}-project`, agent.project, palette.muted).text_size(SMALL_TEXT_SIZE)))
      .when(Boolean(agent.model) && !layout.modelOnSecondLine, el =>
        el.child(modelTag(`${key}-model`, agent.model, palette.muted, palette))))
    .when(word !== null, el => el.child(word))
    .when(figures !== null, el => el.child(figures));
};

const textButton = (id, { label, accessibleLabel, onClick }) => {
  const t = theme();

  return Button.new(id)
    .min_h(24)
    .min_w(24)
    .px(12)
    .py(4)
    .flex()
    .items_center()
    .rounded(6)
    .border(1)
    .border_color(t.border)
    .bg(t.raised)
    .hover(el => el.bg(t.hover))
    .focus(el => el.border_color(t.accent))
    .accessibility_label(accessibleLabel)
    .on_click(onClick)
    .child(label);
};

const shadow = ({ width, size, scenery }) =>
  image(`${SCENERY_DIR}/${scenery.file("sombra")}`)
    .absolute()
    .bottom(-SHADOW_HEIGHT / 3)
    .left(Math.round((width - size) / 2))
    .w(size)
    .h(SHADOW_HEIGHT);

const sparks = (frame, { left, top, size, mark, color }) =>
  SPARKS[frame].map(([x, y]) =>
    div()
      .absolute()
      .left(Math.round(left + x * (size - mark)))
      .top(Math.round(top + y * (size - mark)))
      .w(mark)
      .h(mark)
      .rounded_full()
      .bg(color));

const sleepLetters = (letters, { left, top, size, textSize, color }) =>
  letters.map(({ rise, opacity }) =>
    div()
      .absolute()
      .left(Math.round(left + size * (LETTER_PATH.x + rise * LETTER_PATH.drift)))
      .top(Math.max(0, Math.round(top + size * (LETTER_PATH.y - rise * LETTER_PATH.climb))))
      .text_size(Math.round(textSize * (0.7 + 0.5 * rise)))
      .font_semibold()
      .text_color(color)
      .opacity(opacity)
      .child("z"));

// The water that hides the lower part of a swimmer, and a ring that spreads from it.
const waterAround = ({ ripple, waterline, left, top, size, scenery }) => {
  const oval = scale => {
    const width = size * SUBMERGED.width * scale;
    const height = size * SUBMERGED.height * scale;

    return image(`${SCENERY_DIR}/${scenery.file("onda")}`)
      .absolute()
      .left(Math.round(left + (size - width) / 2))
      .top(Math.round(top + size * (waterline - SUBMERGED.rise) - (height - size * SUBMERGED.height) / 2))
      .w(Math.round(width))
      .h(Math.round(height));
  };

  return [oval(1), oval(1 + 0.3 * ripple).opacity((1 - ripple) * 0.5)];
};

const splash = (sink, { left, size, mark, scenery }) =>
  DROPS.map(([x, y]) =>
    div()
      .absolute()
      .left(Math.round(left + x * size))
      .top(Math.round(size * (y + sink * (1 - y) * 0.6)))
      .w(mark)
      .h(mark)
      .rounded_full()
      .bg(scenery.shine));

// One cell of the sheet of an animal, at `side` by `side`.
const sheetPicture = ({ file, sheet, column, row }, side) => {
  const scale = side / SHEET.frame;
  const step = SHEET.cell * scale;
  const margin = (SHEET.cell - SHEET.frame) / 2 * scale;

  return div().w(side).h(side).overflow_hidden().child(
    image(`${IMAGE_DIR}/${file}`)
      .absolute()
      .left(-(column * step + margin))
      .top(-(row * step + margin))
      .w(SHEET.columns[sheet] * step)
      .h(SHEET.rows[sheet] * step));
};

// A box of fixed size, so a jumping or breathing animal never moves its label.
const animalPicture = (animalId, context) => {
  const { size, key, isMarked, pose, frame, motion, picture: look, motionFrame, palette, isStale, scenery, scale, sleep, facing, load, ripple, sink, inBed } = context;
  const isSwimming = ripple !== null;
  const cell = CELLS[size];
  const sprite = SPRITES[size];
  const isAsleep = pose === "sleep";
  const swell = isAsleep ? 1 + BREATH_SWELL * sleep.breath : 1;
  const side = cell.image * scale * swell;
  const height = cell.headroom + cell.image;
  const left = (cell.width - side) / 2;
  const waterline = WATERLINE[animalId] ?? 1;
  const top = height - side + (isAsleep ? SLEEP_SINK : 0) + sink * side * waterline;
  const loadSpot = LOAD_SPOTS[animalId] ?? LOAD_SPOTS.octopus;
  const loadSide = Math.round(side * loadSpot.side);
  const loadLeft = facing === "right" ? left + side * (1 - loadSpot.x) - loadSide : left + side * loadSpot.x;
  const picture = sheetPicture(spriteFor(look ?? animalId, motion, motionFrame, facing), side)
    .id(`farm-image-${key}`)
    .absolute()
    .left(left)
    .top(top)
    .opacity((POSE_OPACITY[pose] ?? (isStale ? STALE_OPACITY : 1)) * (1 - sink));

  return div()
    .relative()
    .flex_none()
    .w(cell.width)
    .h(height)
    .when(!isSwimming && !inBed, el =>
      el.child(shadow({ width: cell.width, size: Math.round(sprite.shadow * scale), scenery })))
    .child(picture)
    .when(isMarked, el => el.child(highMark({ ...context, animalId, left, top, side })))
    .when(isSwimming, el =>
      el.children(waterAround({ ripple, waterline, left, top: top - sink * side * waterline, size: side, scenery })))
    .when(isSwimming && sink > 0 && sink < 1, el => el.children(splash(sink, { left, size: side, mark: sprite.mark, scenery })))
    .when(Boolean(load), el =>
      el.child(image(`${IMAGE_DIR}/${load}`).id(`farm-load-${key}`).absolute()
        .left(Math.round(loadLeft)).top(Math.round(top + side * loadSpot.y)).w(loadSide).h(loadSide)))
    .when(pose === "celebrate", el =>
      el.children(sparks(frame, { left, top, size: side, mark: sprite.mark, color: palette.success })))
    .when(isAsleep, el =>
      el.children(sleepLetters(sleep.letters, { left, top, size: side, textSize: sprite.sleepText, color: scenery.ink })))
    .when(pose === "stopped", el =>
      el.child(div().absolute().left(left + side - sprite.mark).top(top).w(sprite.mark).h(sprite.mark).bg(scenery.ink)));
};

// Against the head of the animal as it is drawn, inside its picture, so no bubble lands on it.
const highMark = ({ animalId, pose, facing, size, key, left, top, side, palette }) => {
  const width = SPRITES[size].mark * 2.5;
  const [x, down] = HIGH_MARK[animalId][pose === "sleep" ? "asleep" : "awake"];
  const across = pose !== "sleep" && facing === "right" ? 1 - x : x;

  return h_flex()
    .id(`farm-high-${key}`)
    .absolute()
    .top(top + side * down - width / 2)
    .left(left + side * across - width / 2)
    .w(width)
    .h(width)
    .justify_center()
    .items_center()
    .rounded_full()
    .bg(palette.background)
    .border(1)
    .border_color(palette.warning)
    .text_size(SPRITES[size].sleepText)
    .font_semibold()
    .text_color(palette.warning)
    .child("!");
};

// Running is a fixed glyph: sixty spinners would be too much motion.
const farmIcon = (status, palette) => {
  const color = {
    running: palette.accent,
    idle: palette.warning,
    done: palette.success,
    stopped: palette.muted,
  }[status];

  return div().flex_none().text_color(color).child(status === "running" ? SPINNER_FRAMES[0] : STATUS_ICONS[status]);
};

// A plate of the theme background: text contrast does not depend on the landscape.
const plate = (size, palette) =>
  v_flex().h(SPRITES[size].caption).max_w_full().flex_none().justify_center().px(3).rounded(5).bg(palette.background);

// One line: the name is in the tooltip and in the list.
const farmCaption = (agent, { size, number, palette }) => {
  const word = size === "big" ? FARM_WORDS[agent.status] : undefined;

  return plate(size, palette).child(
    h_flex().max_w_full().min_w(0).gap(size === "small" ? 2 : 4).justify_center().items_center()
      .text_size(SMALL_TEXT_SIZE).text_color(palette.text)
      .child(farmIcon(agent.status, palette))
      .child(monoText().flex_none().child(String(number)))
      .when(word !== undefined, el => el.child(div().min_w(0).truncate().text_color(palette.muted).child(word))));
};

// Short for a number alone; wide when a state word goes with it.
const LABEL_WIDTH = { number: 44, word: 104 };
// Estimated, since a mod cannot measure text before drawing it.
const BUBBLE = { height: 18, charWidth: 6.4, padding: 14, gap: 1 };

const labelWidth = (agent, size) =>
  size === "big" && FARM_WORDS[agent.status] !== undefined ? LABEL_WIDTH.word : LABEL_WIDTH.number;

// Herdr slides a box to its new place by itself, between two renders.
const gliding = element => element
  .transition("left", { duration: GLIDE_MS, easing: "linear" })
  .transition("top", { duration: GLIDE_MS, easing: "linear" });

// A new id is a new element, which starts where it is told instead of sliding there.
const glideId = (kind, { key, generation }) => `${kind}-${key}${generation ? `~${generation}` : ""}`;

const farmLabel = (agent, context, { x, y, width, height }) =>
  gliding(h_flex())
    .id(glideId("farm-label", context))
    .absolute()
    .left(x)
    .top(y)
    .w(width)
    .h(height)
    .justify_center()
    .child(farmCaption(agent, context));

const farmBubble = (agent, context, { x, y, width, height }) =>
  gliding(h_flex())
    .id(glideId("farm-bubble", context))
    .absolute()
    .left(x)
    .top(y)
    .w(width)
    .h(height)
    .justify_center()
    .items_center()
    .rounded(9)
    .border(1)
    .border_color(context.palette.border)
    .bg(context.palette.background)
    .text_size(SMALL_TEXT_SIZE)
    .text_color(context.palette.text)
    .child(div().min_w(0).truncate().child(agent.action));

const centered = (slot, size, width, sceneWidth) =>
  Math.min(Math.max(0, slot.x + (CELLS[size].width - width) / 2), sceneWidth - width);

const bubbleOf = (agent, { size, slot, pose }, scene) => {
  if (agent.status !== "running" || !agent.action || (pose !== "work" && pose !== "still")) return null;
  const width = Math.min(scene.width, Math.round(agent.action.length * BUBBLE.charWidth) + BUBBLE.padding);
  const headTop = slot.y + CELLS[size].headroom;

  return { x: centered(slot, size, width, scene.width), y: headTop - BUBBLE.height - BUBBLE.gap, width, height: BUBBLE.height };
};

// Pictures first, then labels and bubbles, so no number is ever covered.
// Barn, silo and standing objects: they hide who is behind, and no bubble goes over them.
const solidThings = (scene, copies) => [
  { ...scene.barn, item: "granero" }, { ...scene.silo, item: "silo" }, { ...scene.house, item: "casa" },
  ...[...stationsOf(scene), ...copies].filter(station => !FLAT_STATIONS.has(station.item)),
].map(thing => ({ ...thing, ground: thing.y + thing.height * (FOOTING[thing.item] ?? FOOTING.station) }));

const pictureOf = ({ size, slot }) => ({
  x: slot.x + (CELLS[size].width - CELLS[size].image) / 2,
  y: slot.y + CELLS[size].headroom,
  width: CELLS[size].image,
  height: CELLS[size].image,
});

const farmerCell = (farmer, context) => {
  const { size, slot } = context;
  const isAtWork = farmer.status === "running" && !farmer.isAsleep;
  const doing = farmer.status !== "running" ? TEXTS.stopping
    : farmer.isAsleep ? TEXTS.sleeping : farmer.isSupervising ? TEXTS.supervising : TEXTS.working;
  const tokens = farmer.tokens === undefined ? null : `contexto ${formatExact(farmer.tokens)} tokens`;

  return gliding(v_flex())
    .id(glideId("farm-farmer", context))
    .absolute()
    .left(slot.x)
    .top(slot.y)
    .w(CELLS[size].width)
    .h(CELLS[size].headroom + CELLS[size].image)
    .items_center()
    .tooltip([TEXTS.mainSession, farmer.project, doing, tokens, isAtWork && farmer.action]
      .filter(Boolean).join(" · "))
    .child(animalPicture("farmer", { ...context, isMarked: false }));
};

const farmActors = (actors, scene, { things, signs, farmers }) => {
  const labels = labelSpots(actors.map(({ agent, context: { size, slot } }) => {
    const width = labelWidth(agent, size);

    return {
      x: centered(slot, size, width, scene.width),
      y: slot.y + CELLS[size].headroom + CELLS[size].image,
      width,
      height: SPRITES[size].caption,
    };
  }), scene.height, signs);
  // A bubble is drawn only where it covers no animal and no label; the tooltip always says it.
  // Farmers have no number, so no label; their bubbles come after the ones of the animals.
  const everybody = [...actors, ...farmers];
  const pictures = everybody.map(({ context }) => pictureOf(context));
  const bubbles = bubbleSpots(
    everybody.map(({ agent, context }) => bubbleOf(agent, context, scene)),
    [...labels, ...pictures, ...signs, ...things],
  );

  return {
    animals: [
      ...actors.map(({ agent, context }) => {
        const isHidden = isCovered(pictureOf(context), context.ground, things);

        return { ground: context.ground, element: farmAnimalCell(agent, { ...context, isHidden }) };
      }),
      ...farmers.map(({ agent, context }) => ({ ground: context.ground, element: farmerCell(agent, context) })),
    ],
    overlays: [
      ...actors.map(({ agent, context }, index) => farmLabel(agent, context, labels[index])),
      ...everybody.flatMap(({ agent, context }, index) =>
        bubbles[index] ? [farmBubble(agent, context, bubbles[index])] : []),
    ],
  };
};

const farmAnimalCell = (agent, context) => {
  const { size, number, now, slot, isHidden } = context;
  const animal = animalFor(agent.type);
  const tokens = agent.tokens === undefined ? null : `contexto ${formatExact(agent.tokens)} tokens`;

  return gliding(v_flex())
    .id(glideId("farm", context))
    .absolute()
    .left(slot.x)
    .top(slot.y)
    .w(CELLS[size].width)
    .h(CELLS[size].headroom + CELLS[size].image)
    .items_center()
    .tooltip([number, animal.name, accessibleName(agent, now), tokens, agent.action].filter(Boolean).join(" · "))
    .child(animalPicture(animal.id, { ...context, isMarked: isContextHigh(agent.tokens) && !isHidden }));
};

const overflowSign = (count, { sign, size, palette }) =>
  v_flex()
    .id("farm-overflow")
    .absolute()
    .left(sign.x)
    .top(sign.y)
    .w(sign.width)
    .items_center()
    .tooltip(counted(count, "agente más en la lista", "agentes más en la lista"))
    .child(plate(size, palette).h(sign.height).text_color(palette.muted).font_semibold().child(`+${count}`));

const houseBoard = (count, { house, size, palette }) =>
  v_flex()
    .id("farm-house-board")
    .absolute()
    .left(Math.round(house.x + (house.width - HOUSE_BOARD.width) / 2))
    .top(Math.round(house.y - HOUSE_BOARD.height - HOUSE_BOARD.gap))
    .w(HOUSE_BOARD.width)
    .items_center()
    .tooltip(counted(count, "sesión durmiendo", "sesiones durmiendo"))
    .child(plate(size, palette).h(HOUSE_BOARD.height).text_color(palette.muted).font_semibold().child(`${count} durmiendo`));

const sceneImage = (file, { x, y, width, height }) =>
  image(`${SCENERY_DIR}/${file}`).absolute().left(Math.round(x)).top(Math.round(y))
    .w(Math.round(width)).h(Math.round(height));

// Herdr samples over the top edge of a big picture and draws a faint line there: that row is cut off.
const trimmedImage = (file, { x, y, width, height }) =>
  div().absolute().left(Math.round(x)).top(Math.round(y) + 1).w(Math.round(width)).h(Math.round(height) - 1)
    .overflow_hidden()
    .child(sceneImage(file, { x: 0, y: -1, width, height }));

// Copies of one picture side by side over `width`, from the left edge of the scene.
const tiles = (file, { width, left = 0, top, tileWidth, tileHeight, bleed = 0 }) =>
  Array.from({ length: Math.ceil(width / tileWidth) }, (_, index) =>
    sceneImage(file, { x: left + index * tileWidth, y: top, width: tileWidth + bleed, height: tileHeight + bleed }));

const sky = (scene, scenery, usage) => {
  const hills = hillsOf(scene.horizon);
  const cloud = scene.horizon * 0.5;

  return [
    ...CLOUDS.map(({ x, y, size }) => sceneImage(scenery.file("nube"),
      { x: scene.width * x, y: scene.horizon * y, width: cloud * size * CLOUD_RATIO, height: cloud * size })),
    usageAstro(scene, scenery, usage),
    ...tiles(scenery.file("lomas"),
      // They overlap by a pixel: between two that only touch, a line of sky shows at some zooms.
      { width: scene.width, top: hills.top, tileWidth: Math.round(hills.height * HILLS_RATIO), tileHeight: hills.height,
        bleed: 1 }),
  ];
};

// The sun or the moon crosses the sky as the five hours go by.
const usageAstro = (scene, scenery, { usage, now }) => {
  const { x, y, width, height } = astroSpot(scene, astroShare(usage?.five_hour ?? null, now));

  return div()
    .id("farm-usage-astro")
    .absolute()
    .left(x)
    .top(y)
    .w(width)
    .h(height)
    .when(Boolean(usage), el => el.tooltip(usageTooltip("five_hour", usage.five_hour, now)))
    .child(sceneImage(scenery.file("astro"), { x: 0, y: 0, width, height }));
};

// One apple of ten falls for each tenth of the week spent; with a new `generation` none slides.
const orchard = (scene, scenery, { usage, now, fallen, generation }) => {
  const { tree } = scene;
  const box = orchardOf(scene);
  const apples = applePlaces(tree, fallen).map((apple, index) =>
    div()
      .id(`farm-apple-${index}-${scene.width}x${scene.height}-${generation}`)
      .absolute()
      .left(Math.round(apple.x - tree.x))
      .top(Math.round(apple.y - tree.y))
      .w(Math.round(apple.width))
      .h(Math.round(apple.height))
      .transition("left", { duration: APPLE_FALL_MS, easing: "ease-in" })
      .transition("top", { duration: APPLE_FALL_MS, easing: "ease-in" })
      .child(sceneImage(scenery.file("manzana"), { x: 0, y: 0, width: apple.width, height: apple.height })));

  return div()
    .id("farm-usage-tree")
    .absolute()
    .left(box.x)
    .top(box.y)
    .w(box.width)
    .h(box.height)
    .when(Boolean(usage), el => el.tooltip(usageTooltip("seven_day", usage.seven_day, now)))
    .child(sceneImage(scenery.file("arbol"), { x: 0, y: 0, width: tree.width, height: tree.height }))
    .children(apples);
};

// The water left in the trough is what is left of the five hours.
const trough = (scene, scenery, { usage, now }) => {
  const { x, y, width, height } = troughSpot(scene);

  return div()
    .id("farm-usage-trough")
    .absolute()
    .left(x)
    .top(y)
    .w(width)
    .h(height)
    .tooltip(usageTooltip("five_hour", usage.five_hour, now))
    .child(sceneImage(scenery.file(`abrevadero-${troughLevel(usage.five_hour.used)}`), { x: 0, y: 0, width, height }));
};

const meadow = (scene, scenery) =>
  Array.from({ length: Math.ceil((scene.height - scene.horizon) / GROUND_TILE.height) }, (_, row) =>
    tiles(scenery.file("suelo"), {
      width: scene.width,
      top: scene.horizon + row * GROUND_TILE.height,
      tileWidth: GROUND_TILE.width,
      tileHeight: GROUND_TILE.height,
      bleed: 1,
    })).flat();

// A stretch of fence from `left` to `right`, cut without squeezing its picture.
const fence = (scenery, { left, right, top, height }) =>
  div().absolute().left(left).top(top).w(Math.max(0, right - left)).h(height).overflow_hidden()
    .children(tiles(scenery.file("valla"),
      { width: right, left: -left, top: 0, tileWidth: Math.round(height * FENCE_RATIO), tileHeight: height }));

// The front fence leaves a gap for the gate, drawn closed or swung open.
const frontFence = (scene, { scenery, isOpen }) => {
  const { x, width } = gateOf(scene);
  const top = scene.height - FRONT_FENCE;
  const pictureWidth = width * GATE_PICTURE.width;
  const pictureHeight = pictureWidth / GATE_PICTURE.ratio;

  return [
    fence(scenery, { left: 0, right: x, top, height: FRONT_FENCE }),
    fence(scenery, { left: x + width, right: scene.width, top, height: FRONT_FENCE }),
    sceneImage(scenery.file(isOpen ? "puerta-abierta" : "puerta-cerrada"),
      { x: x - (pictureWidth - width) / 2, y: scene.height - pictureHeight, width: pictureWidth, height: pictureHeight }),
  ];
};

// The fence of the sides: a rail along each edge with its posts.
const sideRails = (scene, scenery) => [4, scene.width - 4 - POST.rail].map(x =>
  div().absolute().left(x).top(scene.horizon).w(POST.rail)
    .h(scene.height - scene.horizon).bg(WOOD[scenery.suffix]));

const sidePosts = (scene, scenery) => {
  const count = Math.max(0, Math.floor((scene.height - FRONT_FENCE - scene.horizon) / POST.step));

  return Array.from({ length: count }, (_, index) => {
    const ground = scene.horizon + (index + 1) * POST.step;

    return [-3, scene.width - POST.width + 3].map(x => ({
      ground,
      element: sceneImage(scenery.file("poste"), { x, y: ground - POST.height, width: POST.width, height: POST.height }),
    }));
  }).flat();
};

// The context of everybody on the farm, not what has been spent.
const silo = ({ x, y, width, height }, { total, scenery }) =>
  div()
    .id("farm-silo")
    .absolute()
    .left(x)
    .top(y)
    .w(width)
    .h(height)
    .tooltip(`Contexto de los agentes en la granja: ${formatExact(total)} tokens (lleno a partir de ${formatExact(SILO_CAPACITY)}); no es gasto`)
    .child(sceneImage(scenery.file(`silo-${siloLevel(total)}`), { x: 0, y: 0, width, height }));

// Drawn flat on the ground, under everybody: the hole grows while it is dug and fades at the end.
// Its heap of earth goes behind the dog, so there is a drawing for each side.
const plotPicture = (plot, { index, stage, scenery }) =>
  sceneImage(scenery.file(`huerto-${stage}`), plot).id(`farm-plot-${index}-${stage}`);

const holePicture = ({ x, y, width, size, opacity, facing }, scenery) => {
  const mouth = facing === "left" ? HOLE.left : HOLE.right;
  const wide = width * (0.4 + 0.6 * size);
  const tall = wide / HOLE.ratio;

  return image(`${SCENERY_DIR}/${scenery.file(mouth.item)}`)
    .absolute()
    .left(x - wide * mouth.x)
    .top(y - tall * HOLE.mouthY)
    .w(wide)
    .h(tall)
    .opacity(opacity);
};

const bonePicture = ({ slot, facing, size }, scenery) => {
  const width = CELLS[size].image * BONE.share;
  const height = width / BONE.ratio;
  const ahead = CELLS[size].image * BONE.ahead * (facing === "right" ? 1 : -1);

  return image(`${SCENERY_DIR}/${scenery.file("hueso")}`)
    .absolute()
    .left(slot.x + CELLS[size].width / 2 + ahead - width / 2)
    .top(slot.y + CELLS[size].headroom + CELLS[size].image - height * BONE.foot)
    .w(width)
    .h(height);
};

// What an agent has made so far, piled by the object of its job; more of it the bigger its context is.
// A painting that is not on the farm's easel comes with a small one of its own.
const pileContents = ({ animalId, agent }, { width, height }, scenery) => {
  const picture = (item, box) => sceneImage(scenery.file(item), box);
  const made = `${productOfAnimal(animalId)}-${productLevel(agent.tokens)}`;
  if (animalId !== "peacock") return [picture(made, { x: 0, y: 0, width, height })];
  const easel = { x: (width - height * EASEL_RATIO) / 2, y: 0, width: height * EASEL_RATIO, height };

  return [picture("caballete", easel), picture(made, easel)];
};

const pilePicture = (pile, scenery) => {
  const { agent, key, number, box } = pile;

  return {
    ground: box.y + box.height,
    element: div()
      .id(`farm-product-${key}-${productLevel(agent.tokens)}`)
      .absolute()
      .left(box.x)
      .top(box.y)
      .w(box.width)
      .h(box.height)
      .tooltip(`${number} · ${animalFor(agent.type).name} · contexto ${formatExact(agent.tokens)} tokens`)
      .children(pileContents(pile, box, scenery)),
  };
};

// The farm's easel shows the painting of the first painter, whatever it is doing.
const paintingOf = (actors, scene) => {
  const [first] = actors
    .filter(({ agent, context }) => context.animalId === "peacock" && productLevel(agent.tokens) !== null)
    .sort((a, b) => a.context.number - b.context.number);
  if (!first) return null;
  const easel = stationsOf(scene).find(station => station.item === "caballete");

  return { easel, key: first.context.key, level: productLevel(first.agent.tokens) };
};

const paintingPicture = ({ easel, key, level }, scenery) => ({
  // Just in front of its easel.
  ground: easel.y + easel.height * FOOTING.station + 0.1,
  element: sceneImage(scenery.file(`${productOfAnimal("peacock")}-${level}`), easel)
    .id(`farm-product-${key}-${level}`),
});

const farmScene = (scene, { scenery, animals, overlays, signs, isGateOpen, copies, posts, holes, total, painting, piles, usageView, stages }) => {
  const stations = stationsOf(scene);
  const standing = [
    { ...scene.barn, item: "granero" },
    ...stations.filter(station => !FLAT_STATIONS.has(station.item)),
    // A second pair of the same workers gets an object of its own.
    ...copies.filter(copy => !FLAT_STATIONS.has(copy.item)),
  ].map(prop => ({
    ground: prop.y + prop.height * (FOOTING[prop.item] ?? FOOTING.station),
    element: sceneImage(scenery.file(prop.item), prop),
  }));
  // Just behind whoever perches on it.
  const perches = posts.map(post => ({ ground: post.y + post.height - 1, element: sceneImage(scenery.file("poste"), post) }));
  const groundOf = (spot, item) => spot.y + spot.height * FOOTING[item];
  const orchardTree = { ground: groundOf(scene.tree, "arbol"), element: orchard(scene, scenery, usageView) };
  const water = usageView.usage?.five_hour
    ? [{ ground: groundOf(troughSpot(scene), "abrevadero"), element: trough(scene, scenery, usageView) }]
    : [];
  const backTop = scene.horizon - BACK_FENCE.height + BACK_FENCE.overlap;

  return div()
    .relative()
    .flex_none()
    .w(scene.width)
    .h(scene.height)
    .overflow_hidden()
    .rounded(SCENE_RADIUS)
    .bg(scenery.sky)
    .children(sky(scene, scenery, usageView))
    .child(div().absolute().left(0).w_full().bg(scenery.grass).top(scene.horizon).h(scene.height - scene.horizon))
    .children(meadow(scene, scenery))
    .child(fence(scenery, { left: 0, right: scene.width, top: backTop, height: BACK_FENCE.height }))
    .children(sideRails(scene, scenery))
    .child(trimmedImage(scenery.file("estanque"), scene.pond))
    .children([...stations, ...copies].filter(station => FLAT_STATIONS.has(station.item))
      .map(station => sceneImage(scenery.file(station.item), station)))
    .children(holes.map(hole => holePicture(hole, scenery)))
    .children(scene.plots.map((plot, index) => plotPicture(plot, { index, stage: stages[index] ?? 0, scenery })))
    .child(sceneImage(scenery.file("casa"), scene.house))
    .children([...standing, ...perches, orchardTree, ...water, { ground: scene.barn.y + scene.barn.height * FOOTING.granero + 0.1, element: silo(scene.silo, { total, scenery }) },
      ...(painting ? [paintingPicture(painting, scenery)] : []),
      ...piles.map(pile => pilePicture(pile, scenery)), ...sidePosts(scene, scenery), ...animals]
      .sort((a, b) => a.ground - b.ground)
      .map(({ element }) => element))
    .children(frontFence(scene, { scenery, isOpen: isGateOpen }))
    .children(overlays)
    .children(signs);
};

// Flyers rest on land.
const zoneOf = agent => (habitatOf(animalFor(agent.type).id) === "agua" ? "agua" : "tierra");

const agentsOf = view => [
  ...view.groups.flatMap(group => group.lines.map(line => line.agent)), ...view.ended, ...view.unlisted,
];

const notice = text =>
  div().w_full().flex_none().px(PAGE_MARGIN).py(12).text_color(theme().muted).child(text);

const listRows = (view, context) => {
  const { palette } = context;
  // Two terminals may be on the same conversation: the list names it once.
  const mainOf = new Map(view.mains.map(main => [main.sessionId, main]));
  // A main session with no subagents still has its group.
  const alone = [...mainOf.values()]
    .filter(main => !view.groups.some(group => group.sessionId === main.sessionId))
    .map(({ sessionId, project }) => ({ sessionId, project, shortId: sessionId.slice(0, 4), activeCount: 0, lines: [] }));
  const rows = [...view.groups, ...alone].flatMap((group, index) => [
    groupHeader(group, index, palette),
    ...(mainOf.has(group.sessionId) ? [mainRow(mainOf.get(group.sessionId), context)] : []),
    ...group.lines.map(line => agentRow(line, context)),
  ]);
  if (rows.length === 0) rows.push(notice(TEXTS.empty));
  if (view.ended.length > 0) {
    rows.push(endedHeader(palette), ...view.ended.map(agent => endedRow(agent, context)));
  }

  return rows;
};

/**
 * The row to reveal for a navigation key, or null for any other key. Arrows jump
 * past the rows estimated to be on screen, and keep advancing from the last
 * target when that did not move the scroll.
 */
const scrollTarget = (key, { rowCount, cursor, isStuck, offsetY, viewportHeight, contentHeight }) => {
  const last = rowCount - 1;
  if (key === "home") return 0;
  if (key === "end") return last;
  if (key !== "up" && key !== "down") return null;
  const rowHeight = contentHeight / rowCount || LINE_HEIGHT;
  if (key === "down") {
    const below = Math.ceil((offsetY + viewportHeight) / rowHeight);

    return Math.min(last, isStuck ? Math.max(below, cursor + 1) : below);
  }
  const above = Math.floor(offsetY / rowHeight) - 1;

  return Math.max(0, isStuck ? Math.min(above, cursor - 1) : above);
};

const isPaneHidden = isFarm => {
  if (window()?.visible === false) return true;
  // Both windows list the same tabs: a pane beside a terminal must not stop the farm window.
  if (isFarm) return false;
  const ownPanes = panes().filter(pane => pane.mod === MOD_NAME);
  if (ownPanes.length === 0) return false;
  const shownTab = spaces().find(space => space.active)?.tabs.find(tab => tab.active)?.id;

  return !ownPanes.some(pane => pane.tab === shownTab);
};

class FarmView extends View {
  init(props) {
    this.source = props?.source;
  }

  render() {
    return farmSources.get(this.source)?.() ?? div();
  }
}

export default class ClaudeAgents extends View {
  init(_props, cx) {
    this.rootsOverride = modProps()?.roots;
    this.isFarm = modProps()?.granja === true;
    this.numbers = new Map();
    this.looks = new Map();
    this.naps = new Map();
    this.places = { tierra: new Map(), agua: new Map() };
    this.life = new Map();
    this.farmers = new Map();
    this.spots = new Map();
    this.drawn = new Map();
    this.glides = new Map();
    this.digs = new Map();
    this.piles = { scene: "", boxes: new Map() };
    // Sizes are kept in window px: a change of zoom does not measure the pane again.
    this.paneSize = { width: 0, height: 0 };
    // Room measured for the farm while the list stands beside it.
    this.farmRoom = null;
    this.isPaused = false;
    this.pausedAt = 0;
    this.usageSnapshots = [];
    this.usageReadAt = 0;
    this.apples = { hasData: false, fallen: 0, generation: 0 };
    this.hasMotion = false;
    this.hasActivity = false;
    this.tick = 0;
    this.scroll = ScrollHandle.new();
    this.focusHandle = cx.focus_handle();
    this.reader = createReader({ exec, exists, readdir, home: home() });
    this.view = null;
    this.viewAt = 0;
    this.unreadable = 0;
    this.hasFailed = false;
    this.isReading = false;
    this.readingSince = 0;
    this.readTurn = 0;
    this.rowCount = 0;
    this.cursor = 0;
    this.keyOffset = null;
    this.signature = "";
    if (this.isFarm) {
      nextFarmId += 1;
      this.farmId = nextFarmId;
      farmSources.set(this.farmId, () => this.farmContent());
      this.farmView = cx.new(FarmView, { source: this.farmId });
    }
    if (checking()) return;
    this.listenCommands(cx);
    // No read here: Herdr may never deliver a program started by `init` in a new copy.
    cx.timer.every(REFRESH_MS, cx => {
      if (isPaneHidden(this.isFarm)) return;
      this.refresh(cx);
      if (this.isFarm) this.refreshUsage(cx);
    });
    if (this.isFarm) this.animate(cx);
  }

  close() {
    farmSources.delete(this.farmId);
  }

  // Moves and swaps pictures by timer: it redraws the window, so only while some animal is moving on screen.
  animate(cx) {
    cx.timer.every(MOVE_MS, cx => {
      if (!this.hasMotion || window()?.visible === false) return;
      this.tick += 1;
      if (this.hasActivity || this.tick % CALM_TICKS === 0) cx.notify(this.farmView);
    });
  }

  listenCommands(cx) {
    cx.spawn(async cx => {
      for (;;) {
        if ((await nextCommand()) === "focus") this.focusHandle.focus();
        cx.notify();
      }
    });
  }

  refresh(cx) {
    // `scan` does not allow overlapping calls: timer, button and keys share this guard.
    if (this.isReading && Date.now() - this.readingSince < LOST_READ_MS) return;
    this.isReading = true;
    this.readingSince = Date.now();
    this.readTurn += 1;
    const turn = this.readTurn;
    cx.spawn(async cx => {
      try {
        const reading = await this.read();
        // Given up as lost and replaced by a newer one: neither its data nor the guard are its own.
        if (turn !== this.readTurn) return;
        // Freed here: a task that Herdr cuts while applying runs no `finally`.
        this.isReading = false;
        if (reading) this.applyReading(reading);
        else this.hasFailed = true;
        if (this.needsRedraw()) this.redraw(cx);
      } finally {
        if (turn === this.readTurn) this.isReading = false;
      }
    });
  }

  async read() {
    try {
      const roots = await this.reader.findRoots(this.rootsOverride);
      const reading = await this.reader.scan(roots);
      // Only the farm has farmers: the pane reads nothing of the main sessions.
      if (this.isFarm) {
        reading.mains = await this.reader.scanMain(roots);
        reading.open = await this.reader.scanOpen(roots);
      }

      return reading;
    } catch {
      // Any failed read is reported by the pane itself; messages may carry paths.
      return null;
    }
  }

  // The view is kept with its time, so old data never ages into «sin actividad».
  applyReading({ records, unreadable, mains = [], open = null }) {
    const isFirst = this.view === null;
    this.viewAt = Date.now();
    this.view = buildView(records, this.viewAt, mains, open);
    if (this.isFarm) this.syncFarm(this.viewAt, isFirst);
    this.unreadable = unreadable;
    this.hasFailed = false;
  }

  // Who is in the farm and where, after a reading or a resume.
  syncFarm(now, isFirst) {
    // A paused farm keeps everybody where they are; the changes show on resume.
    if (!this.isPaused || isFirst) {
      const farmers = this.farmersNow();
      this.life = updateLife(this.life, [...agentsOf(this.view), ...farmers.values()], now, isFirst);
      this.farmers = farmers;
    }
    const present = this.presentAgents();
    const farmers = this.presentFarmers();
    const keys = present.map(agentKey);
    this.numbers = assignNumbers(this.numbers, keys);
    this.looks = assignVariants(this.looks, [
      ...present.map(agent => ({ key: agentKey(agent), animalId: animalFor(agent.type).id })),
      ...farmers.map(farmer => ({ key: agentKey(farmer), animalId: "farmer", isLeaving: farmer.status === "stopped" })),
    ]);
    this.updatePlaces();
    this.forgetAbsent(present, farmers);
  }

  // The farmers of the last reading, and the ones that have to walk out.
  farmersNow() {
    const inside = [...this.farmers.values()].filter(farmer => farmer.status === "running");
    // The terminal is who the farmer is: `/clear` gives it another session.
    const picked = new Map(pickMains(inside.map(farmer => farmer.sessionId), this.view.mains)
      .map(main => [main.farmerId ?? main.sessionId,
        { ...main, sessionId: main.farmerId ?? main.sessionId, id: MAIN_ID, status: "running" }]));
    for (const farmer of this.presentFarmers()) {
      if (!picked.has(farmer.sessionId)) picked.set(farmer.sessionId, { ...farmer, status: "stopped" });
    }

    return picked;
  }

  presentFarmers() {
    return [...this.farmers.values()].filter(farmer => this.phaseOf(farmer).phase !== "fuera");
  }

  forgetAbsent(present, farmers) {
    const keys = new Set([...present, ...farmers].map(agentKey));
    for (const memory of [this.spots, this.drawn, this.glides, this.naps]) {
      for (const key of memory.keys()) if (!keys.has(key)) memory.delete(key);
    }
    // A dog that nobody draws any more cannot stop digging by itself.
    const placed = new Set(present.filter(agent => this.placeOf(agent) !== undefined).map(agentKey));
    for (const [key, dig] of this.digs) {
      if (dig.until === Infinity && !placed.has(key)) this.digs.set(key, { ...dig, until: this.farmTime() });
    }
  }

  get width() {
    return this.paneSize.width / settings().zoom;
  }

  get height() {
    return this.paneSize.height / settings().zoom;
  }

  // A window too low for the farm keeps the list alone, at full width.
  isAside() {
    return this.isFarm && isListAside(this.width) && sceneOf(this.width, this.height) !== null;
  }

  // Width, window height and, when the farm fills its column, the height measured for it.
  farmSize() {
    if (!this.isAside()) return [this.width, this.height];
    if (!this.farmRoom) return [this.width - LIST_WIDTH, this.height];
    const { zoom } = settings();

    return [this.farmRoom.width / zoom + 2 * PAGE_MARGIN, this.height, this.farmRoom.height / zoom];
  }

  // Where each agent rests: it depends on the agents, their habitat and the size of the window.
  updatePlaces() {
    const scene = sceneOf(...this.farmSize());
    if (!this.isFarm || !this.view || !scene) return;
    for (const zone of Object.keys(this.places)) {
      const capacity = slotsOf(scene, "small", zone).length;
      const agents = this.presentAgents().filter(agent => zoneOf(agent) === zone);
      const keys = pickVisible(agents, capacity).map(agentKey);
      this.places[zone] = assignPlaces(this.places[zone], keys, capacity);
    }
  }

  // The time of the farm: it stops with the pause and with a failed reading.
  farmTime() {
    if (this.isPaused) return this.pausedAt;

    return this.hasFailed ? this.viewAt : Date.now();
  }

  phaseOf(agent) {
    // Launched during a pause: it has not come in yet.
    return phaseAt(this.life.get(agentKey(agent)), this.farmTime())
      ?? { phase: isEnded(agent) || this.isPaused ? "fuera" : "dentro", share: 1 };
  }

  // Who is in the farm: everybody who has not finished walking out.
  presentAgents() {
    return this.view ? agentsOf(this.view).filter(agent => this.phaseOf(agent).phase !== "fuera") : [];
  }

  placeOf(agent) {
    return this.places[zoneOf(agent)].get(agentKey(agent));
  }

  needsRedraw() {
    const signature = JSON.stringify([
      this.hasFailed,
      this.unreadable,
      this.view?.groups.length,
      this.view?.ended.map(agent => agent.id),
      [...this.numbers.keys()],
    ]);
    const isChanged = signature !== this.signature;
    this.signature = signature;

    const hasLiveRows = (this.view?.groups.length ?? 0) > 0;

    // The farm is drawn again even with nothing new: a render Herdr interrupted is only replaced by another.
    return this.isFarm || isChanged || this.hasFailed || hasLiveRows;
  }

  togglePause(cx) {
    this.isPaused = !this.isPaused;
    this.pausedAt = Date.now();
    // Without waiting for the next reading: whoever was launched meanwhile comes in now.
    if (!this.isPaused && this.view) this.syncFarm(this.farmTime(), false);
    this.redraw(cx);
  }

  onKey(event, cx) {
    const hasFarmView = this.isFarm && this.view !== null;
    // With the farm on screen, Enter and Space belong to its button.
    const retryKeys = hasFarmView ? ["r"] : ["enter", "space", "r"];
    if (this.hasFailed && retryKeys.includes(event.key)) return this.refresh(cx);
    if (hasFarmView && event.key === "p") return this.togglePause(cx);
    if (this.rowCount === 0) return;
    const offsetY = this.scroll.offset().y;
    const index = scrollTarget(event.key, {
      rowCount: this.rowCount,
      cursor: this.cursor,
      isStuck: offsetY === this.keyOffset,
      offsetY,
      viewportHeight: this.scroll.viewport_size().height,
      contentHeight: this.scroll.content_size().height,
    });
    if (index === null) return;
    this.cursor = index;
    this.keyOffset = offsetY;
    this.scroll.scroll_to_item(index);
    cx.notify();
  }

  header(layout) {
    const t = theme();
    const view = this.view;
    const summary = [
      view.sessionCount ? counted(view.sessionCount, "sesión", "sesiones") : null,
      view.endedCount ? counted(view.endedCount, "terminado", "terminados") : null,
    ].filter(Boolean).join(" · ");
    const summaryText = () => div().min_w(0).truncate().text_color(t.muted).child(summary);
    const isSummaryBelow = layout.headerTwoLines;
    const warning = this.warning();
    const box = isSummaryBelow ? v_flex().gap(4) : h_flex().gap(12).items_center().justify_between();

    return box
      .w_full()
      .flex_none()
      .px(PAGE_MARGIN)
      .py(8)
      .border_b(1)
      .border_color(t.border)
      .child(this.counter().when(!isSummaryBelow && summary !== "", row => row.child(summaryText())))
      .when(isSummaryBelow && summary !== "", el => el.child(summaryText()))
      .when(warning !== null, el => el.child(warning));
  }

  counter() {
    const t = theme();
    const isLive = this.view.activeCount > 0 && !this.hasFailed;

    return h_flex()
      .min_w(0)
      .gap(8)
      .items_center()
      .child(monoText()
        .flex_none()
        .text_size(COUNT_TEXT_SIZE)
        .font_semibold()
        .text_color(isLive ? t.accent : t.muted)
        .child(String(this.view.activeCount)))
      .child(div().flex_none().font_medium().text_color(isLive ? t.foreground : t.muted).child(TEXTS.running));
  }

  warning() {
    const t = theme();
    const box = color => div().min_w(0).truncate().text_size(SMALL_TEXT_SIZE).text_color(color);
    if (this.hasFailed && this.view) {
      return box(t.ansi1).child(`Sin actualizar desde hace ${formatElapsed(Date.now() - this.viewAt)}`);
    }
    if (this.unreadable === 0) return null;

    return box(t.blocked).child(
      counted(this.unreadable, "agente con datos incompletos", "agentes con datos incompletos"),
    );
  }

  errorState() {
    const t = theme();

    return v_flex()
      .w_full()
      .flex_none()
      .px(PAGE_MARGIN)
      .py(12)
      .gap(12)
      .items_start()
      .child(div().w_full().text_color(t.ansi1).child(TEXTS.readError))
      .child(textButton("agentes-retry", {
        label: TEXTS.retry,
        accessibleLabel: TEXTS.retry,
        onClick: (_event, cx) => this.refresh(cx),
      }));
  }

  // Apart from the agents: its failures keep the last data and never mark the farm as failed.
  refreshUsage(cx) {
    // Also the guard against overlapping reads: each of its programs gives up long before.
    if (Date.now() - this.usageReadAt < USAGE_EVERY_MS) return;
    this.usageReadAt = Date.now();
    cx.spawn(async () => {
      try {
        this.applyUsage(await this.reader.readUsage(await this.reader.findRoots(this.rootsOverride)));
      } catch {
        // No permission or no home folder: what was read before stays on screen.
      }
    });
  }

  applyUsage(snapshots) {
    this.usageSnapshots = snapshots;
  }

  usage(now) {
    return usageOf(this.usageSnapshots, now);
  }

  // A new generation is a new element: apples jump back on a reset, or show fallen at once on the first data.
  appleState(usage) {
    const hasData = Boolean(usage?.seven_day);
    const fallen = hasData ? fallenApples(usage.seven_day.used) : 0;
    const isJump = (hasData && !this.apples.hasData) || fallen < this.apples.fallen;
    this.apples = { hasData, fallen, generation: this.apples.generation + (isJump ? 1 : 0) };

    return this.apples;
  }

  usageRow(width) {
    const now = Date.now();
    const usage = this.usage(now);
    const palette = paletteOf(this.hasFailed);
    const detail = usage
      ? `${usageTooltip("five_hour", usage.five_hour, now)}\n\n${usageTooltip("seven_day", usage.seven_day, now)}`
      : "Sin datos de uso: actívalos con la status line (herdr/README.md).";

    return div()
      .id("agentes-usage")
      .w_full()
      .flex_none()
      .px(PAGE_MARGIN)
      .py(4)
      .text_size(SMALL_TEXT_SIZE)
      .text_color(isUsageHigh(usage) ? palette.warning : palette.muted)
      .tooltip(detail)
      .child(usageLine(usage, now, { isShort: width < LIST_WIDTH }));
  }

  farmModel() {
    if (!this.isFarm) return null;
    const agents = this.presentAgents();
    const highest = {
      tierra: Math.max(0, ...this.places.tierra.values()),
      agua: Math.max(0, ...this.places.agua.values()),
    };
    const layout = farmLayout(agents.length, highest, ...this.farmSize());

    return layout && { ...layout, agents };
  }

  stopMotion() {
    this.hasMotion = false;
    this.hasActivity = false;
  }

  // Built by the retained farm view, many times a second while something moves.
  farmContent() {
    const model = this.farmModel();
    if (!model) {
      this.stopMotion();

      return div();
    }
    const { scene, size, slots, agents } = model;
    const palette = paletteOf(this.hasFailed);
    const scenery = sceneryFor(isDarkColor(theme().background));
    // Lanes follow the numbers, so a worker keeps its own while the others stay.
    const placed = troupeOf(agents
      .filter(agent => this.placeOf(agent) !== undefined)
      .sort((a, b) => this.numbers.get(agentKey(a)) - this.numbers.get(agentKey(b))));
    const actors = placed
      .map(member => this.farmAnimal(member, { scene, size, slots, palette, scenery }))
      .sort((a, b) => a.slot.y - b.slot.y);
    const copies = [...new Map(actors.filter(actor => actor.prop)
      .map(({ prop }) => [`${prop.item}/${prop.x}/${prop.y}`, prop])).values()];
    const posts = actors.flatMap(({ post }) => (post ? [post] : []));
    const hidden = agents.length - placed.length;
    const farmers = this.presentFarmers().map(farmer => this.farmerActor(farmer, { scene, size, palette, scenery }));
    const { animals, overlays } = farmActors(actors, scene,
      { things: solidThings(scene, copies), signs: hidden > 0 ? [scene.sign] : [], farmers });
    const bones = actors.filter(({ context }) => context.pose === "celebrate" && context.animalId === "dog")
      .map(({ context }) => bonePicture(context, scenery));
    // Every sleeping session counts, also the ones that have no farmer.
    const sleepers = this.view.mains.filter(main => main.isAsleep).length;
    const signs = [
      ...(hidden > 0 ? [overflowSign(hidden, { sign: scene.sign, size, palette })] : []),
      houseBoard(sleepers, { house: scene.house, size, palette }),
    ];

    const walkers = [
      ...agents.filter(agent => habitatOf(animalFor(agent.type).id) === "tierra"), ...farmers.map(({ agent }) => agent),
    ];
    const isGateOpen = walkers.some(agent => ["entrando", "saliendo"].includes(this.phaseOf(agent).phase));

    const painting = paintingOf(actors, scene);
    const piles = this.pilesOf(actors, { scene, size, painted: painting?.key });
    const holes = this.holesAt(scene, size);
    const total = contextTotal(agents);
    const now = Date.now();
    const usage = this.usage(now);
    const drawing = farmScene(scene, {
      scenery, animals, overlays, signs: [...bones, ...signs], isGateOpen, copies, posts, holes, total,
      painting, piles, usageView: { usage, now, ...this.appleState(usage) },
      // Whoever is leaving may share its plot with who took over its look: the one staying paints it.
      stages: Object.fromEntries([...farmers].sort((a, b) => Number(b.isLeaving) - Number(a.isLeaving))
        .map(({ plot, stage }) => [plot, stage])),
    });
    // Set at the very end: a render that Herdr cuts must not leave the animation stopped.
    const isStill = this.isPaused || this.hasFailed;
    const moving = [...actors, ...farmers].filter(actor => actor.isMoving);
    this.hasMotion = !isStill && (holes.length > 0 || moving.length > 0);
    this.hasActivity = moving.some(actor => actor.context.pose !== "sleep");

    return drawing;
  }

  // Kept from one render to the next, so nobody's pile moves while the window stays the same.
  pilesOf(actors, { scene, size, painted }) {
    const owners = actors
      .filter(({ agent, context }) => productLevel(agent.tokens) !== null && context.key !== painted)
      .map(({ agent, context: { key, animalId, number } }) => ({ agent, key, animalId, number }))
      .sort((a, b) => a.number - b.number)
      .slice(0, MAX_PILES);
    const where = `${scene.width}x${scene.height}/${size}`;
    const previous = this.piles.scene === where ? this.piles.boxes : new Map();
    const resting = actors.filter(actor => actor.isResting)
      .map(({ slot }) => ({ x: slot.x, y: slot.y, width: CELLS[size].width, height: CELLS[size].height }));
    const boxes = productSpots({ scene, size, agents: owners, previous, resting });
    this.piles = { scene: where, boxes };

    return owners.filter(owner => boxes.has(owner.key)).map(owner => ({ ...owner, box: boxes.get(owner.key) }));
  }

  // Every dog that has dug leaves its holes, also after it stops, until they fade.
  holesAt(scene, size) {
    const time = this.farmTime();
    const holes = [...this.digs].flatMap(([key, dig]) => {
      const found = holesOf({ scene, size, number: dig.number, time, from: dig.from, until: Math.min(dig.until, time) });
      if (found.length === 0 && time - dig.until > HOLE_MS) this.digs.delete(key);

      return found;
    });

    return capHoles(holes);
  }

  trackDig(key, { number, isDigging, time }) {
    const dig = this.digs.get(key);
    if (isDigging) {
      const enteredAt = this.life.get(key)?.enteredAt;
      this.digs.set(key, { number, from: enteredAt ?? -Infinity, until: Infinity });
    } else if (dig && dig.until === Infinity) this.digs.set(key, { ...dig, until: time });
  }

  // Grows with each jump that must not be shown as a slide.
  generationOf(key, next) {
    const previous = this.glides.get(key);
    const hasMoved = previous !== undefined && (previous.x !== next.x || previous.y !== next.y);
    const generation = (previous?.generation ?? 0) + (hasMoved && !isContinuous(previous, next) ? 1 : 0);
    this.glides.set(key, { ...next, generation });

    return generation;
  }

  // The scene is there with no agents at all; they appear inside as they are launched.
  farm(isAside) {
    if (!this.farmModel()) {
      this.stopMotion();

      return null;
    }
    const t = theme();
    const palette = paletteOf(this.hasFailed);
    const activeCount = this.view?.activeCount ?? 0;

    return v_flex()
      .id("agentes-farm")
      .role("group")
      .accessibility_label(`Granja: ${activeCount} en ejecución. El detalle está en la lista.`)
      .px(PAGE_MARGIN)
      .py(8)
      .gap(6)
      .when(!isAside, el => el.w_full().flex_none().border_b(1).border_color(t.border))
      .when(isAside, el => el.flex_1().min_w(0).h_full().min_h(0))
      .child(this.farmTitle(palette))
      .child(isAside ? this.farmArea() : this.farmView);
  }

  // Takes what the title leaves; the farm inside is absolute, so it never changes the measure.
  farmArea() {
    return div()
      .id("agentes-farm-area")
      .relative()
      .flex_1()
      .min_h(0)
      .w_full()
      .overflow_hidden()
      .on_size_change((size, cx) => {
        this.farmRoom = { width: size.width, height: size.height };
        this.updatePlaces();
        this.drawn.clear();
        this.redraw(cx);
      })
      .child(div().absolute().top(0).left(0).child(this.farmView));
  }

  list(rows) {
    return v_flex()
      .id("agentes-list")
      .flex_1()
      .min_h(0)
      .pb(PAGE_MARGIN)
      .overflow_y_scrollbar()
      .track_scroll(this.scroll)
      .children(rows);
  }

  body(farm, rows, isAside) {
    const usageRow = this.isFarm ? this.usageRow(isAside ? LIST_WIDTH : this.width) : null;
    if (!isAside) return [farm, usageRow, this.list(rows)].filter(Boolean);

    return [h_flex()
      .flex_1()
      .min_h(0)
      .w_full()
      .items_stretch()
      .child(farm)
      .child(v_flex()
        .w(LIST_WIDTH)
        .flex_none()
        .h_full()
        .min_h(0)
        .border_l(1)
        .border_color(theme().border)
        .child(usageRow)
        .child(this.list(rows)))];
  }

  // A change of data redraws both the pane and the farm.
  redraw(cx) {
    cx.notify();
    if (this.farmView) cx.notify(this.farmView);
  }

  // Workers walk their route; the rest stay at their place. A pause freezes them where they are.
  farmAnimal({ agent, animal, lane }, { scene, size, slots, palette, scenery }) {
    const key = agentKey(agent);
    const number = this.numbers.get(key);
    const isStill = this.isPaused || this.hasFailed;
    const { phase, share } = this.phaseOf(agent);
    const isTravelling = phase === "entrando" || phase === "saliendo";
    const pose = isStill || phase === "dentro" ? poseFor(agent, this.viewAt, isStill)
      : phase === "celebrando" ? "celebrate" : "work";
    const isAsleep = pose === "sleep";
    const isMoving = pose === "work" || pose === "celebrate" || (isAsleep && !isStill);
    const time = this.farmTime();
    const habitat = habitatOf(animal.id);
    const isWorker = agent.status === "running" && hasLane({ scene, size, animalId: animal.id, lane });
    const motion = isWorker ? workMotion({ scene, size, animalId: animal.id, time, number, lane }) : null;
    const rest = motion ?? slots[zoneOf(agent)][this.placeOf(agent) - 1];
    // Whoever leaves starts from where it was last drawn.
    const isLeaving = phase === "saliendo" || phase === "celebrando";
    const origin = isLeaving ? this.spots.get(key) ?? rest : rest;
    if (!isLeaving) this.spots.set(key, rest);
    const moved = isTravelling ? travelSpot({ scene, size, habitat, phase, share, origin }) : origin;
    // Paused or stale: whoever was drawn stays there, even if its state has changed.
    const kept = isStill ? this.drawn.get(key) ?? moved : moved;
    if (!isStill) this.drawn.set(key, kept);
    // A branch in mid air holds nobody: a flyer that perches comes down to the ground under it.
    const slot = isPerched(animal.id, pose) && kept.ground !== undefined
      ? { ...kept, y: kept.ground - CELLS[size].headroom - CELLS[size].image }
      : kept;
    // The picture: on the road it walks; arrived at an end of its route it does its job.
    const gait = pose !== "work" ? pose : isTravelling || !motion || !motion.isWorking ? "walk" : "work";
    const motionFrame = !isTravelling && motion && pose === "work" ? motion.frame : spriteFrame(gait, time, number);
    // Depth: the line of the ground under it. A flyer on its way passes in front of everything.
    const feet = slot.y + CELLS[size].headroom + CELLS[size].image;
    const still = slot.isOverhead ? slot.ground : feet;
    const ground = habitat === "aire" && isTravelling ? Infinity : !isTravelling && motion && !isStill ? motion.ground : still;
    if (animal.id === "dog" && !isStill) {
      this.trackDig(key, { number, isDigging: agent.status === "running" && phase === "dentro", time });
    }
    // Where its job or its rest is: a change of it is a jump, not a walk.
    const anchor = [scene.width, scene.height, size, motion ? `job/${lane}` : `rest/${this.placeOf(agent)}`].join("/");
    const generation = this.generationOf(key, { anchor, time, x: slot.x, y: slot.y });
    const context = {
      size,
      key,
      generation,
      animalId: animal.id,
      number,
      slot,
      ground,
      motion: gait,
      picture: this.looks.get(key) ?? animal.id,
      scale: slot.scale,
      facing: slot.facing ?? "left",
      load: isTravelling || isLeaving ? null : motion?.load ?? null,
      sink: slot.sink ?? 0,
      ripple: habitat === "agua" ? ((isStill ? 0 : time) / RIPPLE_MS + number * 0.3) % 1 : null,
      palette,
      scenery,
      now: this.viewAt,
      isStale: this.hasFailed,
      pose,
      sleep: isAsleep ? sleepMotion(isStill ? 0 : time, number) : null,
      motionFrame,
      frame: isStill ? 0 : frameFor(time, number),
    };

    return { agent, slot, context, isMoving, isResting: !motion, prop: motion?.prop ?? null, post: motion?.post ?? null };
  }

  // Where a farmer is and what it does (see huerto.js): on its plot while its session works; when the
  // turn ends it harvests, takes the crop to the barn and lies down in its bed. First seen asleep,
  // it is in bed already.
  farmerPlace(key, { isAsleep, isStill, scene, size, look, actionIds }) {
    const time = this.farmTime();
    const where = `${scene.width}x${scene.height}/${size}`;
    const nap = this.naps.get(key);
    const barnWay = wayToBarn({ scene, size, look });
    const bedWay = wayToBed({ scene, size, look, from: barnDoor(scene) });
    const way = { toBarn: barnWay.length, toBed: bedWay.length };
    // A window of another size has its garden, its barn and its house elsewhere. A failed reading
    // takes the clock back to the last one: nothing moves for that, nor afterwards.
    const isPlaced = nap && nap.where === where;
    const from = isPlaced ? nap : settled({ ...way, isAsleep, worked: nap?.worked, seen: nap?.seen, spent: nap?.spent });
    const state = isStill && isPlaced ? nap : stepFarmer(from,
      { ...way, isAsleep, speed: HOUSE.speed, actionIds, dt: isPlaced ? Math.max(0, time - nap.at) : 0 });
    this.naps.set(key, { ...state, at: Math.max(nap?.at ?? time, time), where });

    const doing = doingOf(state, { ...way, isAsleep });
    const isToBed = state.walked > way.toBarn;
    const route = isToBed ? bedWay : barnWay;
    const share = route.length > 0 ? (isToBed ? state.walked - way.toBarn : state.walked) / route.length : 0;
    const point = route.at(Math.min(1, share));
    const isForward = isAsleep || state.isCarrying;
    const isWalking = doing === "walk" || doing === "carry";
    const cell = CELLS[size];
    const height = cell.headroom + cell.image;
    const stand = {
      x: point.x - cell.width / 2,
      y: point.y - height,
      ground: point.y,
      scale: farmerScale(scene, size, point.y),
      // At work it looks at its crop, to the right of where it stands.
      facing: !isWalking || (point.dx > 0) === isForward ? "right" : "left",
    };
    // In bed it is as wide as the house says, with its middle on the mattress.
    const side = scene.house.width * HOUSE.side;
    const spot = doing === "bed"
      ? { ...stand, y: point.y + side / 2 - SLEEP_SINK - height, scale: side / cell.image }
      : stand;

    return { doing, stand, spot, stage: stageOf(state) };
  }

  // On its plot it sows, waters and hoes, also while its agents work: only a pause stops it.
  farmerActor(farmer, { scene, size, palette, scenery }) {
    const key = agentKey(farmer);
    const isStill = this.isPaused || this.hasFailed;
    const { phase, share } = this.phaseOf(farmer);
    const isTravelling = phase === "entrando" || phase === "saliendo";
    const look = this.looks.get(key) ?? FARMER_LOOKS[0];
    const number = FARMER_LOOKS.indexOf(look);
    const time = this.farmTime();
    const { doing, stand, spot, stage } = this.farmerPlace(key,
      { isAsleep: farmer.isAsleep === true, isStill, scene, size, look: number, actionIds: farmer.actionIds });
    const isAsleep = doing === "bed" && phase === "dentro";
    const isLeaving = phase === "saliendo";
    // In and out of the farm it walks: from and to the floor under its bed, not from the mattress.
    const origin = isLeaving ? this.spots.get(key) ?? stand : stand;
    if (!isLeaving) this.spots.set(key, stand);
    const moved = isTravelling ? travelSpot({ scene, size, habitat: "tierra", phase, share, origin }) : spot;
    const slot = isStill ? this.drawn.get(key) ?? moved : moved;
    if (!isStill) this.drawn.set(key, slot);
    const gait = isAsleep ? "sleep" : isTravelling ? "walk"
      : isStill ? "still" : doing === "bed" ? "walk" : doing;
    const pose = gait === "still" || gait === "sleep" ? gait : "work";
    const anchor = [scene.width, scene.height, size, "farmer"].join("/");
    const context = {
      size,
      key,
      generation: this.generationOf(key, { anchor, time, x: slot.x, y: slot.y }),
      slot,
      // In bed it sorts by its mattress, not by the foot of its picture.
      ground: isTravelling ? slot.y + CELLS[size].headroom + CELLS[size].image : stand.ground,
      inBed: isAsleep,
      motion: gait,
      picture: look,
      scale: slot.scale,
      facing: slot.facing,
      load: null,
      sink: 0,
      ripple: null,
      palette,
      scenery,
      isStale: this.hasFailed,
      pose,
      sleep: isAsleep ? sleepMotion(isStill ? 0 : time, number) : null,
      motionFrame: spriteFrame(gait, time, number),
      frame: 0,
    };

    return { agent: farmer, context, isMoving: !isStill, plot: number, stage, isLeaving };
  }

  farmTitle(palette) {
    return h_flex()
      .w_full()
      .justify_between()
      .items_center()
      .child(div().text_size(SMALL_TEXT_SIZE).font_semibold().text_color(palette.muted).child(TEXTS.farm))
      .child(textButton("agentes-farm-pause", {
        label: this.isPaused ? TEXTS.resume : TEXTS.pause,
        accessibleLabel: this.isPaused ? TEXTS.resumeHelp : TEXTS.pauseHelp,
        onClick: (_event, cx) => this.togglePause(cx),
      }));
  }

  rows(layout) {
    if (!this.view) return [this.hasFailed ? this.errorState() : notice(TEXTS.loading)];

    const palette = paletteOf(this.hasFailed);
    // An empty number keeps the rows aligned once an agent has left the farm.
    const numberOf = agent => (this.isFarm ? this.numbers.get(agentKey(agent)) ?? "" : null);

    // In the farm window the figure is always in the list, however narrow it is.
    const shown = this.isFarm ? { ...layout, showTokens: true } : layout;

    return listRows(this.view, { now: this.viewAt, layout: shown, palette, numberOf });
  }

  render() {
    const t = theme();
    const layout = layoutFor(this.width);
    const isAside = this.isAside();
    const rows = this.rows(isAside ? layoutFor(LIST_WIDTH) : layout);
    this.rowCount = rows.length;
    const farm = this.farm(isAside);

    return v_flex()
      .id("agentes-root")
      .track_focus(this.focusHandle)
      .on_key_down((event, cx) => this.onKey(event, cx))
      .on_size_change((size, cx) => {
        this.paneSize = { width: size.width, height: size.height };
        this.updatePlaces();
        this.drawn.clear();
        this.redraw(cx);
      })
      .size_full()
      .min_h(0)
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(TEXT_SIZE)
      // Before the first successful read there is nothing to summarize.
      .when(this.view !== null, el => el.child(this.header(layout)))
      .children(this.body(farm, rows, isAside));
  }
}
