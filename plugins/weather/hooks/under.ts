import type { MoteKind } from '../types'

export type { MoteKind } from '../types'

// The layer under the interface: motes that fly and fall over the whole window, behind whatever is written there.
// Each kind of mote either falls out of the window or piles; those that pile, of whatever kind, lie in one heap at the
// window's foot. Places are in pixels of a cell so wide and so tall, which makes a half of a cell about square.
export const CELL = { width: 14, height: 31 }
const HALF = CELL.height / 2

export const MOTE_KINDS = ['snow', 'rain', 'hail', 'leaf'] as const satisfies readonly MoteKind[]
// The layer moves so many times a second.
export const UNDER_TICKS_PER_SECOND = 24
// A mote: where it is and how fast it goes, how long it waits before it moves and how long it has moved, how it turns
// and flutters, and whether it piles.
export type Mote = {
  kind: MoteKind
  x: number
  y: number
  vx: number
  vy: number
  colour: number
  wait: number
  age: number
  turn: number
  flutter: number
  phase: number
  isPiling: boolean
}
// The motes in flight; the heap: for each column of the window, the colours of the pieces lying there, from the foot
// up, each half a cell tall; and the water, in drops: rain that piles lies level across the window, not in a heap.
export type Under = { motes: Mote[]; heap: number[][]; water: number }
// So many drops across a column make the water a piece deeper there.
export const DROPS_PER_PIECE = 4

// How deep the water stands, in pieces, in a window so many columns wide.
const depthOf = (water: number, columns: number) => water / (Math.max(1, columns) * DROPS_PER_PIECE)
type Size = { columns: number; rows: number }
type Random = () => number

const between = ([low, high]: readonly [number, number], random: Random) => low + random() * (high - low)

// The rows under the conversation (the band, the prompt, the status lines), over which a rainbow and the snowman stand.
const FOOT_ROWS = 9

// Snow comes down from above the window, spread evenly across it, slowly and swaying, over a while.
const SNOW = {
  colours: [0xffffff, 0xe6f2ff, 0xcfe4ff],
  fall: [55, 130] as const,
  sway: 26,
  swaySpeed: [0.8, 2.2] as const,
  over: 1.2,
  above: 2,
}

export const snowMotes = ({ columns }: Size, count: number, isPiling: boolean, random: Random): Mote[] => {
  const width = columns * CELL.width
  return Array.from({ length: count }, () => ({
    kind: 'snow',
    x: random() * width,
    y: -random() * CELL.height * SNOW.above,
    vx: 0,
    vy: between(SNOW.fall, random),
    colour: SNOW.colours[Math.floor(random() * SNOW.colours.length)] ?? 0xffffff,
    wait: random() * SNOW.over,
    age: 0,
    turn: 0,
    flutter: between(SNOW.swaySpeed, random),
    phase: random(),
    isPiling,
  }))
}

// Rain comes down fast from above the window, in thin streaks; hail slower, in grains.
const RAIN = { colours: [0x6fb7ff, 0x4a90e2, 0x9fd0ff], fall: [900, 1300] as const, slant: -90, over: 0.3, above: 2 }
const HAIL = { colours: [0xffffff, 0xdfe6ee, 0xb8c4d2], fall: [520, 820] as const, over: 0.4, above: 2 }
// Leaves blow in from the left edge at every height and across, bobbing as they go.
const LEAF = { colours: [0x6fbf4a, 0x3f9a3a, 0xe0a030, 0xd9662a, 0xa0522d], blow: [260, 460] as const, sink: [20, 80] as const, bob: 46, flutter: [3, 8] as const, turn: [3, 9] as const, before: 3 }

const fallen = (kind: 'rain' | 'hail', { columns }: Size, count: number, isPiling: boolean, random: Random): Mote[] => {
  const of = kind === 'rain' ? RAIN : HAIL
  const width = columns * CELL.width
  return Array.from({ length: count }, () => ({
    kind,
    x: random() * width,
    y: -random() * CELL.height * of.above,
    vx: kind === 'rain' ? RAIN.slant : 0,
    vy: between(of.fall, random),
    colour: of.colours[Math.floor(random() * of.colours.length)] ?? 0xffffff,
    wait: random() * of.over,
    age: 0,
    turn: 0,
    flutter: 0,
    phase: random(),
    isPiling,
  }))
}

const blown = ({ rows }: Size, count: number, isPiling: boolean, random: Random): Mote[] =>
  Array.from({ length: count }, () => ({
    kind: 'leaf',
    x: -random() * CELL.width * LEAF.before,
    y: random() * rows * CELL.height,
    vx: between(LEAF.blow, random),
    vy: between(LEAF.sink, random),
    colour: LEAF.colours[Math.floor(random() * LEAF.colours.length)] ?? 0xffffff,
    wait: 0,
    age: 0,
    turn: between(LEAF.turn, random),
    flutter: between(LEAF.flutter, random),
    phase: random(),
    isPiling,
  }))

// So many motes of a kind, as that kind comes.
export const motesOf = (kind: MoteKind, size: Size, count: number, isPiling: boolean, random: Random): Mote[] =>
  kind === 'snow' ? snowMotes(size, count, isPiling, random) : kind === 'leaf' ? blown(size, count, isPiling, random) : fallen(kind, size, count, isPiling, random)

// A piece comes to rest on its column, or where that column stands this much taller than a neighbour, on the
// neighbour: so the heap lies in mounds.
const SPILL_FROM = 2

// A piece comes to lie on a column, unless the column already stands as tall as the window, when it is gone.
const put = (heap: number[][], at: number, colour: number, top: number) => heap.map((stack, index) => (index === at && stack.length < top ? [...stack, colour] : stack))

const landed = (heap: number[][], column: number, colour: number, top: number, random: Random) => {
  let at = column
  for (;;) {
    const here = heap[at]?.length ?? 0
    const lower = [at - 1, at + 1].filter(side => side >= 0 && side < heap.length && here - (heap[side]?.length ?? 0) >= SPILL_FROM)
    if (lower.length === 0) {
      break
    }
    at = lower[Math.floor(random() * lower.length)] ?? at
  }
  return put(heap, at, colour, top)
}

// The layer a moment on: each mote waits or moves; one that falls onto the foot of the window or onto what lies there
// comes to rest if it piles, and one that does not is gone once it is out of the window, by its foot or by a side it
// is not blowing in from.
// A piece comes to rest on the heap, through whatever water stands over it; rain joins the water at its surface.
// Only what comes down over the window lands: what reaches the foot beside it is gone. What lies there piles to the
// window's top, the water too, and no higher.
const SIDE_CELLS = 4

export const advance = (under: Under, { columns, rows }: Size, seconds: number, random: Random): Under => {
  const foot = rows * CELL.height
  const width = columns * CELL.width
  const side = CELL.width * SIDE_CELLS
  const top = rows * 2
  const brim = top * columns * DROPS_PER_PIECE
  let heap = under.heap
  let water = under.water
  const motes: Mote[] = []
  for (const mote of under.motes) {
    if (mote.wait > 0) {
      motes.push({ ...mote, wait: mote.wait - seconds })
      continue
    }
    const age = mote.age + seconds
    const vy = mote.vy
    // Snow sways about the way the wind drives it.
    const sway = mote.kind === 'snow' ? Math.sin(age * mote.flutter + mote.phase * 2 * Math.PI) * SNOW.sway : 0
    const bob = mote.kind === 'leaf' ? Math.sin(age * mote.flutter + mote.phase * 2 * Math.PI) * LEAF.bob : 0
    const x = mote.x + (mote.vx + sway) * seconds
    const y = mote.y + (vy + bob) * seconds
    const column = Math.min(columns - 1, Math.max(0, Math.floor(x / CELL.width)))
    const lying = heap[column]?.length ?? 0
    const rest = mote.kind === 'rain' ? Math.max(lying, depthOf(water, columns)) : lying
    const isOver = x >= 0 && x < width
    if (vy > 0 && mote.isPiling && isOver && y >= foot - rest * HALF) {
      if (mote.kind === 'rain') {
        water = Math.min(brim, water + 1)
      } else {
        heap = landed(heap, column, mote.colour, top, random)
      }
    } else if (y < foot && !(x < -side && mote.vx <= 0) && !(x > width + side && mote.vx >= 0)) {
      motes.push({ ...mote, x, y, vy, age })
    }
  }
  return { motes, heap, water }
}

// Each kind of mote is set to pile or not: the kinds that pile, with one put in or taken out.
export const withPiling = (piling: readonly MoteKind[], kind: MoteKind, isPiling: boolean): MoteKind[] =>
  isPiling ? (piling.includes(kind) ? [...piling] : [...piling, kind]) : piling.filter(one => one !== kind)

// The sky: lightning, fog and a rainbow, which are no motes. Each lasts so many ticks more; a bolt is the cells it
// runs through, from the top of the window down.
export type Bolt = { cells: [column: number, row: number][]; ticksLeft: number }
export type Sky = { bolt: Bolt | null; fog: number; rainbow: number; sun: number; clouds: number; snowman: number }
export const CLEAR_SKY: Sky = { bolt: null, fog: 0, rainbow: 0, sun: 0, clouds: 0, snowman: 0 }
export const isClear = (sky: Sky) => sky.bolt === null && sky.fog === 0 && sky.rainbow === 0 && sky.sun === 0 && sky.clouds === 0 && sky.snowman === 0
// A bolt shows for so many ticks, and for the first of them every blank of the window flashes.
const BOLT = { ticks: 5, flashTicks: 2, from: [0.2, 0.8] as const, reach: [0.5, 0.85] as const, branchAt: 0.4, branchRows: 4 }

// Lightning strikes: from the top of the window down, a cell aside or none at each row, with a branch part way.
export const struck = ({ columns, rows }: Size, random: Random): Bolt => {
  const end = Math.max(1, Math.floor(rows * between(BOLT.reach, random)))
  const within = (column: number) => Math.min(columns - 1, Math.max(0, column))
  const cells: [number, number][] = []
  let column = within(Math.floor(columns * between(BOLT.from, random)))
  for (let row = 0; row < end; row += 1) {
    cells.push([column, row])
    column = within(column + Math.floor(random() * 3) - 1)
  }
  const fork = cells[Math.floor(end * BOLT.branchAt)] ?? [column, 0]
  const way = random() < 0.5 ? -1 : 1
  for (let step = 1; step <= BOLT.branchRows && fork[1] + step < rows; step += 1) {
    cells.push([within(fork[0] + way * step), fork[1] + step])
  }
  return { cells, ticksLeft: BOLT.ticks }
}

export const skyAfter = (sky: Sky): Sky => ({
  bolt: sky.bolt === null || sky.bolt.ticksLeft <= 1 ? null : { ...sky.bolt, ticksLeft: sky.bolt.ticksLeft - 1 },
  fog: Math.max(0, sky.fog - 1),
  rainbow: Math.max(0, sky.rainbow - 1),
  sun: Math.max(0, sky.sun - 1),
  clouds: Math.max(0, sky.clouds - 1),
  snowman: Math.max(0, sky.snowman - 1),
})

// The window as a Raster takes it. From the back: a rainbow's arch, fog's dim ground, what stands in the sky and the
// water with the heap standing in it (two pieces to a cell), the motes in flight and a bolt of lightning, each a
// glyph in its colour; elsewhere a blank on no ground, which paints nothing. As lightning strikes, every cell's ground
// flashes.
const CELL_FIELDS = 3
const DEFAULT_COLOUR = 0x01000000
// Half a cell where no piece is.
const NO_PIECE = -1
const BLANK = 0x20
const UPPER_HALF = 0x2580
const LOWER_HALF = 0x2584
// A leaf facing the eye is a quarter of a cell; one seen edge-on is a thin stroke, leaning as
// it turns.
const QUARTERS = [
  [0x2598, 0x259d],
  [0x2596, 0x2597],
] as const
const EDGE_ON = 0.45
const STROKES = [0x2502, 0x2571, 0x2500, 0x2572]
// A flake of snow, small or large; a grain of hail; a streak of rain, straight or driven aslant.
const FLAKES = [0x00b7, 0x2022, 0x2217]
const GRAINS = [0x2022, 0x25cf]
const STREAKS = { straight: 0x2502, aslant: 0x2571, aslantFrom: 0.25 }
const BOLT_GLYPHS = { down: 0x2502, left: 0x2571, right: 0x2572 }
const BOLT_COLOUR = 0xfff6b0
const FLASH_GROUND = 0xcfdcff
// Fog: two dim grounds, where two slow waves across the window run high; it thins out over its last ticks.
const FOG = { grounds: [0x2a2f38, 0x3a404c], from: 0.55, thick: 1.2, thinTicks: 24, thinBy: 1.5 }
// Water: its body, its top piece, and the crest a ripple raises here and there. The ripples run along the surface,
// lifting it by up to so much of a piece.
const WATER = { body: 0x1f5fbf, top: 0x4f9fe8, crest: 0x9fd4ff, ripple: 1.2, along: 0.45, speed: 0.22 }
// A rainbow: seven bands, each half a cell thick, in a wide, shallow arch over the conversation. It is the top of a
// large circle whose middle lies under the conversation's foot: its feet stand so far apart, as a share of the
// window's width, and it rises so high, as a share of half that span and of the conversation's height at the most.
// It comes and goes over so many ticks.
const RAINBOW = { colours: [0xff3b30, 0xff9500, 0xffcc00, 0x34c759, 0x32ade6, 0x5856d6, 0xaf52de], span: 0.94, rise: 0.56, up: 0.88, fadeTicks: 24 }

// The times of day, and the hour each begins at: the night runs on past midnight to the morning.
export const DAYTIMES = ['morning', 'noon', 'evening', 'night'] as const
export type Daytime = (typeof DAYTIMES)[number]
const DAYTIME_FROM: readonly (readonly [hour: number, daytime: Daytime])[] = [[5, 'morning'], [10, 'noon'], [16, 'evening'], [19, 'night']]

export const daytimeAt = (hour: number): Daytime => DAYTIME_FROM.findLast(([from]) => hour >= from)?.[1] ?? 'night'

// The time of day a word names, if it names one.
export const daytimeNamed = (word: string) => DAYTIMES.find(daytime => daytime === word) ?? null

// The sun: a disc, a cell's half to a dot, with rays about it that are long and short by turns. It stands so many
// columns in from a side of the window.
const SUN = { radius: 3.4, rays: 8, raysFrom: 5, raysTo: [7.2, 8.6], rayWidth: 0.21, turnTicks: 12, aside: 11, fadeTicks: 24 }
// The sun by the time of day: the side of the window it stands at, how far down from the window's top, and its
// colours. It is low on the left in the morning, high on the right at noon, and low on the right and red in the
// evening.
const SUN_AT: Record<Exclude<Daytime, 'night'>, { isLeft: boolean; down: number; core: number; ray: number }> = {
  morning: { isLeft: true, down: 21, core: 0xffe9a0, ray: 0xf2c060 },
  noon: { isLeft: false, down: 9, core: 0xffd84a, ray: 0xe89a20 },
  evening: { isLeft: false, down: 21, core: 0xff7a3c, ray: 0xd9482b },
}
// At night the moon stands where the noon sun does: the sun's disc with a bite out of it, a disc so wide set so far
// up and to the left. Stars stand over the conversation, one to so many cells, each changing its glyph every so many
// ticks in a turn of its own.
const MOON = { colour: 0xdfe6f5, bite: 3, biteAt: { across: -2.2, down: -0.9 } }
const STARS = { colour: 0xf4f1d0, cellsEach: 70, glyphs: [0x00b7, 0x2217, 0x002b, 0x00b7], twinkleTicks: 18, apart: 7 }
// Clouds: one for every so many columns of the window, each on a row of its own and at a pace of its own, all
// drifting to the right and coming round again.
const CLOUDS = {
  sprite: ['....####......', '..########.##.', '.#############', '##############', '.============.'],
  inks: {
    morning: { '#': 0xc4ccd8, '=': 0x9aa4b3 },
    noon: { '#': 0x8a929e, '=': 0x6b7380 },
    evening: { '#': 0xd08a6a, '=': 0x9a5a58 },
    night: { '#': 0x4a5266, '=': 0x343b4d },
  } as Record<Daytime, Record<string, number>>,
  columnsEach: 24,
  tops: [1, 5, 0, 7, 3],
  pace: 0.07,
  quicker: 0.4,
  fadeTicks: 24,
}
// The snowman: a bucket on its head, a scarf, a carrot and two buttons, in faint inks. `a` and `b` are the two places
// a pupil takes in an eye, by the side it looks to. It stands so many columns in from the window's right edge.
const SNOWMAN = {
  sprite: ['....HHH....', '...HHHHH...', '...WWWWW...', '..WWWWWWW..', '..WabWabW..', '..WWWNWWW..', '...WWWWW...', '..SSSSSSS..', '..WWWWWWW..', '.WWWWBWWWW.', 'WWWWWWWWWWW', 'WWWWWBWWWWW', 'WWWWWWWWWWW', '.WWWWWWWWW.'],
  snow: 0x7c8694,
  inks: { W: 0x7c8694, H: 0x3f5f8f, S: 0x8a3a3a, N: 0xb86a1e, B: 0x3a4048 } as Record<string, number>,
  pupil: 0x14161a,
  right: 3,
  fadeTicks: 24,
  gazeTicks: 36,
  gazes: ['left', 'left', 'right', 'left', 'right', 'right', 'left', 'right', 'right', 'left'] as const,
  blinkEvery: 100,
  blinkTicks: 3,
}

// Where the snowman looks at a tick: to a side for a while, and now and then its eyes are shut for a blink.
export const gazeAt = (tick: number): 'left' | 'right' | 'shut' =>
  tick % SNOWMAN.blinkEvery >= SNOWMAN.blinkEvery - SNOWMAN.blinkTicks ? 'shut' : (SNOWMAN.gazes[Math.floor(tick / SNOWMAN.gazeTicks) % SNOWMAN.gazes.length] ?? 'left')

const glyphOf = (mote: Mote) => {
  if (mote.kind === 'snow') {
    return FLAKES[Math.floor(mote.phase * FLAKES.length)] ?? BLANK
  }
  if (mote.kind === 'hail') {
    return GRAINS[Math.floor(mote.phase * GRAINS.length)] ?? BLANK
  }
  if (mote.kind === 'rain') {
    return Math.abs(mote.vx) > mote.vy * STREAKS.aslantFrom ? STREAKS.aslant : STREAKS.straight
  }
  if (Math.abs(Math.cos(mote.flutter * mote.age)) < EDGE_ON) {
    const turned = ((((mote.turn * mote.age) / Math.PI) % 1) + 1) % 1
    return STROKES[Math.floor(turned * STROKES.length)] ?? BLANK
  }
  const down = Math.floor((((mote.y / CELL.height) % 1) + 1) % 1 * QUARTERS.length)
  const across = Math.floor((((mote.x / CELL.width) % 1) + 1) % 1 * 2)
  return QUARTERS[down]?.[across] ?? UPPER_HALF
}

const dimmed = (colour: number, share: number) => (Math.round(((colour >> 16) & 0xff) * share) << 16) | (Math.round(((colour >> 8) & 0xff) * share) << 8) | Math.round((colour & 0xff) * share)

export const scene = (under: Under, { columns, rows }: Size, sky: Sky = CLEAR_SKY, tick = 0, daytime: Daytime = 'noon') => {
  const cells = new Uint32Array(columns * rows * CELL_FIELDS)
  const isFlash = sky.bolt !== null && sky.bolt.ticksLeft > BOLT.ticks - BOLT.flashTicks
  const put = (column: number, row: number, glyph: number, colour: number, ground: number) => {
    if (column < 0 || column >= columns || row < 0 || row >= rows) {
      return
    }
    const at = (row * columns + column) * CELL_FIELDS
    cells[at] = glyph
    cells[at + 1] = colour
    cells[at + 2] = isFlash && ground === DEFAULT_COLOUR ? FLASH_GROUND : ground
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      put(column, row, BLANK, DEFAULT_COLOUR, DEFAULT_COLOUR)
    }
  }
  if (sky.rainbow > 0) {
    const width = columns * CELL.width
    const ground = Math.max(1, rows - FOOT_ROWS) * CELL.height
    const reach = (width * RAINBOW.span) / 2
    const rise = Math.min(ground * RAINBOW.up, reach * RAINBOW.rise)
    // The circle through the arch's two feet and its top.
    const outer = (reach * reach + rise * rise) / (2 * rise)
    const middle = { x: width / 2, y: ground - rise + outer }
    const share = Math.min(1, sky.rainbow / RAINBOW.fadeTicks)
    const bandAt = (column: number, half: number) => {
      const y = half * HALF + HALF / 2
      const band = Math.floor((outer - Math.hypot(column * CELL.width + CELL.width / 2 - middle.x, y - middle.y)) / HALF)
      const colour = RAINBOW.colours[band]
      return y >= ground || band < 0 || colour === undefined ? null : dimmed(colour, share)
    }
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const upper = bandAt(column, row * 2)
        const lower = bandAt(column, row * 2 + 1)
        if (upper !== null) {
          put(column, row, UPPER_HALF, upper, lower ?? DEFAULT_COLOUR)
        } else if (lower !== null) {
          put(column, row, LOWER_HALF, lower, DEFAULT_COLOUR)
        }
      }
    }
  }
  if (sky.fog > 0) {
    const from = FOG.from + Math.max(0, 1 - sky.fog / FOG.thinTicks) * FOG.thinBy
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const thick = Math.sin(column * 0.21 + tick * 0.03 + row * 1.3) + Math.sin(column * 0.09 - tick * 0.018 + row * 0.7)
        if (thick > from) {
          put(column, row, BLANK, DEFAULT_COLOUR, FOG.grounds[thick > FOG.thick ? 1 : 0] ?? DEFAULT_COLOUR)
        }
      }
    }
  }
  // What is made of pieces (what stands in the sky, the water and the heap) is gathered half a cell at a time, from
  // the window's top down, and then painted two halves to a cell.
  const halves = new Int32Array(columns * rows * 2).fill(NO_PIECE)
  const lay = (column: number, half: number, colour: number) => {
    if (column >= 0 && column < columns && half >= 0 && half < rows * 2) {
      halves[half * columns + column] = colour
    }
  }
  // A picture of dots, a line of text to a row of them: each letter is laid in its ink, and any other left clear.
  const stamp = (sprite: readonly string[], left: number, top: number, inks: Record<string, number>, share: number) => {
    sprite.forEach((line, down) => {
      for (let across = 0; across < line.length; across += 1) {
        const ink = inks[line[across] ?? '']
        if (ink !== undefined) {
          lay(left + across, top + down, dimmed(ink, share))
        }
      }
    })
  }
  if (sky.sun > 0) {
    const share = Math.min(1, sky.sun / SUN.fadeTicks)
    // Nothing of the sky is drawn under the conversation's foot.
    const ground = Math.max(0, rows - FOOT_ROWS) * 2
    const at = SUN_AT[daytime === 'night' ? 'noon' : daytime]
    const middle = { column: at.isLeft ? SUN.aside : columns - SUN.aside, half: at.down }
    const reach = daytime === 'night' ? SUN.radius : (SUN.raysTo[Math.floor(tick / SUN.turnTicks) % SUN.raysTo.length] ?? SUN.raysFrom)
    const between = (Math.PI * 2) / SUN.rays
    for (let half = middle.half - Math.ceil(reach); half <= Math.min(ground - 1, middle.half + Math.ceil(reach)); half += 1) {
      for (let column = middle.column - Math.ceil(reach); column <= middle.column + Math.ceil(reach); column += 1) {
        const far = Math.hypot(column - middle.column, half - middle.half)
        if (daytime === 'night') {
          if (far <= SUN.radius && Math.hypot(column - middle.column - MOON.biteAt.across, half - middle.half - MOON.biteAt.down) > MOON.bite) {
            lay(column, half, dimmed(MOON.colour, share))
          }
          continue
        }
        const turned = Math.atan2(half - middle.half, column - middle.column)
        const offRay = Math.abs(turned - Math.round(turned / between) * between)
        if (far <= SUN.radius) {
          lay(column, half, dimmed(at.core, share))
        } else if (far >= SUN.raysFrom && far <= reach && offRay <= SUN.rayWidth) {
          lay(column, half, dimmed(at.ray, share))
        }
      }
    }
    if (daytime === 'night') {
      // Each star keeps the place its number gives it, scattered as if by chance.
      const scattered = (star: number, by: number) => (((Math.sin(star * by) * 43758.5453) % 1) + 1) % 1
      const skyRows = Math.max(0, rows - FOOT_ROWS)
      for (let star = 0; star < Math.floor((columns * skyRows) / STARS.cellsEach); star += 1) {
        const glyph = STARS.glyphs[Math.floor((tick + star * STARS.apart) / STARS.twinkleTicks) % STARS.glyphs.length] ?? BLANK
        put(Math.floor(scattered(star + 1, 12.9898) * columns), Math.floor(scattered(star + 1, 78.233) * skyRows), glyph, dimmed(STARS.colour, share), DEFAULT_COLOUR)
      }
    }
  }
  if (sky.clouds > 0) {
    const share = Math.min(1, sky.clouds / CLOUDS.fadeTicks)
    const wide = CLOUDS.sprite[0]?.length ?? 0
    const lane = columns + wide
    const count = Math.max(1, Math.round(columns / CLOUDS.columnsEach))
    for (let cloud = 0; cloud < count; cloud += 1) {
      const gone = (cloud * lane) / count + tick * CLOUDS.pace * (1 + (cloud % 3) * CLOUDS.quicker)
      stamp(CLOUDS.sprite, Math.floor(gone % lane) - wide, (CLOUDS.tops[cloud % CLOUDS.tops.length] ?? 0) * 2, CLOUDS.inks[daytime], share)
    }
  }
  if (sky.snowman > 0) {
    const gaze = gazeAt(tick)
    const inks = { ...SNOWMAN.inks, a: gaze === 'left' ? SNOWMAN.pupil : SNOWMAN.snow, b: gaze === 'right' ? SNOWMAN.pupil : SNOWMAN.snow }
    const wide = SNOWMAN.sprite[0]?.length ?? 0
    stamp(SNOWMAN.sprite, columns - SNOWMAN.right - wide, Math.max(0, rows - FOOT_ROWS) * 2 - SNOWMAN.sprite.length, inks, Math.min(1, sky.snowman / SNOWMAN.fadeTicks))
  }
  const depth = depthOf(under.water, columns)
  const level = Math.floor(depth)
  for (let column = 0; column < columns; column += 1) {
    // The column's pieces from the foot up: the heap's, and over them the water's, to where its surface stands here.
    const stack = under.heap[column] ?? []
    const surface = under.water > 0 ? Math.floor(depth + ((Math.sin(column * WATER.along + tick * WATER.speed) + 1) / 2) * WATER.ripple) : 0
    for (let piece = 0; piece < Math.max(stack.length, surface); piece += 1) {
      lay(column, rows * 2 - 1 - piece, stack[piece] ?? (piece >= level ? WATER.crest : piece === level - 1 ? WATER.top : WATER.body))
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const upper = halves[row * 2 * columns + column] ?? NO_PIECE
      const lower = halves[(row * 2 + 1) * columns + column] ?? NO_PIECE
      if (upper !== NO_PIECE) {
        put(column, row, UPPER_HALF, upper, lower === NO_PIECE ? DEFAULT_COLOUR : lower)
      } else if (lower !== NO_PIECE) {
        put(column, row, LOWER_HALF, lower, DEFAULT_COLOUR)
      }
    }
  }
  // What flies is drawn where no piece lies: it passes behind the heap, the water and whatever stands in the sky.
  for (const mote of under.motes) {
    const column = Math.floor(mote.x / CELL.width)
    const row = Math.floor(mote.y / CELL.height)
    if (mote.wait <= 0 && mote.y >= 0 && (halves[row * 2 * columns + column] ?? NO_PIECE) === NO_PIECE && (halves[(row * 2 + 1) * columns + column] ?? NO_PIECE) === NO_PIECE) {
      put(column, row, glyphOf(mote), mote.colour, DEFAULT_COLOUR)
    }
  }
  sky.bolt?.cells.forEach(([column, row], index) => {
    const next = sky.bolt?.cells[index + 1]
    const glyph = next === undefined || next[1] !== row + 1 || next[0] === column ? BOLT_GLYPHS.down : next[0] < column ? BOLT_GLYPHS.left : BOLT_GLYPHS.right
    put(column, row, glyph, BOLT_COLOUR, DEFAULT_COLOUR)
  })
  return cells
}

// The weathers: what each lets fall, a second, and for how long (the sun and clouds let nothing fall); a storm drives its rain aslant and a blizzard its
// snow, and a storm and thunder bring lightning every so many ticks.
export const WEATHERS = ['sunny', 'cloudy', 'snow', 'blizzard', 'rain', 'thunder', 'storm', 'hail', 'wind', 'fog', 'rainbow'] as const
export type Weather = (typeof WEATHERS)[number]
export const WEATHER_SECONDS: Record<Weather, number> = { sunny: 15, cloudy: 20, snow: 20, blizzard: 15, rain: 15, thunder: 4, storm: 15, hail: 10, wind: 10, fog: 12, rainbow: 8 }
const WEATHER_MOTES: Record<Weather, Partial<Record<MoteKind, number>>> = {
  sunny: {},
  cloudy: {},
  snow: { snow: 16 },
  blizzard: { snow: 150 },
  rain: { rain: 70 },
  thunder: {},
  storm: { rain: 120, leaf: 6 },
  hail: { hail: 26 },
  wind: { leaf: 14 },
  fog: {},
  rainbow: {},
}
const STRIKES: Partial<Record<Weather, { every: number; at: number }>> = { thunder: { every: 30, at: 0 }, storm: { every: 60, at: 20 } }
const STORM_SLANT = -380
// A blizzard drives its snow aslant and down faster, and brings it in from beyond the window's right edge, by so
// much of the window's width, so that it reaches the right side too.
const BLIZZARD = { slant: -300, faster: 3.6, beyond: 1.3 }

// What a weather stands in the sky for its while: a blizzard dims the window as fog does, and a snowman keeps the
// snow company.
const STANDING: Partial<Record<Weather, keyof Omit<Sky, 'bolt'>>> = { sunny: 'sun', cloudy: 'clouds', snow: 'snowman', blizzard: 'fog', fog: 'fog', rainbow: 'rainbow' }

// The sky as a weather coming on leaves it; what already stands there for longer stays so.
export const skyUnder = (sky: Sky, weather: Weather): Sky => {
  const what = STANDING[weather]
  return what === undefined ? sky : { ...sky, [what]: Math.max(WEATHER_SECONDS[weather] * UNDER_TICKS_PER_SECOND, sky[what]) }
}

export const weatherNamed = (word: string) => WEATHERS.find(weather => weather === word) ?? null

// What a weather lets fall in one tick of its while, and whether lightning strikes in it. A kind's motes pile or not
// as that kind is set.
export const falling = (weather: Weather, tick: number, size: Size, piling: readonly MoteKind[], random: Random) => {
  const motes = MOTE_KINDS.flatMap(kind => {
    const rate = WEATHER_MOTES[weather][kind]
    return rate === undefined ? [] : motesOf(kind, size, Math.floor(rate / UNDER_TICKS_PER_SECOND + random()), piling.includes(kind), random)
  }).map(mote =>
    weather === 'storm' && mote.kind === 'rain'
      ? { ...mote, vx: STORM_SLANT }
      : weather === 'blizzard'
        ? { ...mote, vx: BLIZZARD.slant, vy: mote.vy * BLIZZARD.faster, x: mote.x * (1 + BLIZZARD.beyond) }
        : mote,
  )
  const strikes = STRIKES[weather]
  return { motes, isStruck: strikes !== undefined && tick % strikes.every === strikes.at }
}

// The kind of mote a word names, if it names one.
export const moteKindNamed = (word: string) => MOTE_KINDS.find(kind => kind === word) ?? null
