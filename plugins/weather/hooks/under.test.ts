import { expect, test } from 'claude-code/testing'

import { CELL, CLEAR_SKY, DAYTIMES, DROPS_PER_PIECE, MOTE_KINDS, UNDER_TICKS_PER_SECOND, WEATHERS, WEATHER_SECONDS, advance, daytimeAt, daytimeNamed, falling, gazeAt, isClear, moteKindNamed, motesOf, scene, skyAfter, skyUnder, snowMotes, struck, weatherNamed, withPiling } from './under'
import type { Daytime, Mote, Sky, Under } from './under'

const SIZE = { columns: 20, rows: 10 }
const FOOT = SIZE.rows * CELL.height
const DEFAULT = 0x01000000
const LOWER = 0x2584
const UPPER = 0x2580

// Draws that run evenly through [0, 1), so that what is thrown by chance can be counted on.
const evenly = () => {
  let turn = 0
  return () => {
    turn += 1
    return (turn * 0.6180339887) % 1
  }
}

const empty = (): Under => ({ motes: [], heap: Array.from({ length: SIZE.columns }, () => []), water: 0 })

const dropping = (column: number, y: number, isPiling: boolean, colour = 0xffffff): Mote => ({
  kind: 'snow',
  x: column * CELL.width + CELL.width / 2,
  y,
  vx: 0,
  vy: 200,
  colour,
  wait: 0,
  age: 1,
  turn: 0,
  flutter: 0,
  phase: 0,
  isPiling,
})

test('snow comes down from above the window, spread evenly across it', () => {
  const motes = snowMotes(SIZE, 200, true, evenly())
  const width = SIZE.columns * CELL.width
  for (const mote of motes) {
    expect(mote.kind).toBe('snow')
    expect(mote.y).toBeLessThanOrEqual(0)
    expect(mote.vy).toBeGreaterThan(0)
    expect(mote.isPiling).toBe(true)
  }
  // Every quarter of the window gets its share.
  const quarters = [0, 1, 2, 3].map(quarter => motes.filter(mote => Math.floor((mote.x / width) * 4) === quarter).length)
  for (const share of quarters) {
    expect(share).toBeGreaterThan(30)
  }
})

test('a mote that does not pile falls out of the window and is gone; the heap is left as it was', () => {
  const before = { ...empty(), motes: [dropping(3, FOOT - 1, false)] }
  const after = advance(before, SIZE, 0.1, evenly())
  expect(after.motes).toEqual([])
  expect(after.heap.every(stack => stack.length === 0)).toBe(true)
})

test('a mote that piles comes to rest on the foot of the window, and the next on top of it', () => {
  const first = advance({ ...empty(), motes: [dropping(3, FOOT - 1, true, 0x111111)] }, SIZE, 0.1, evenly())
  expect(first.motes).toEqual([])
  expect(first.heap[3]).toEqual([0x111111])
  // The second meets the first half a cell above the foot.
  const second = advance({ ...first, motes: [dropping(3, FOOT - CELL.height / 2 - 1, true, 0x222222)] }, SIZE, 0.1, evenly())
  expect(second.heap[3]).toEqual([0x111111, 0x222222])
})

test('motes of every kind that pile lie in the one heap', () => {
  const hail: Mote = { ...dropping(5, FOOT - 1, true, 0xff0000), kind: 'hail' }
  const snow = dropping(5, FOOT - 1, true, 0xffffff)
  const after = advance({ ...empty(), motes: [hail, snow] }, SIZE, 0.1, evenly())
  expect(after.heap.flat().sort((one, other) => one - other)).toEqual([0xff0000, 0xffffff])
})

test('a column much taller than its neighbour spills onto it, so the heap lies in mounds', () => {
  const heap = empty().heap.map((stack, column) => (column === 8 ? [1, 1, 1] : stack))
  const after = advance({ motes: [dropping(8, FOOT - CELL.height * 2, true, 0x999999)], heap, water: 0 }, SIZE, 0.1, evenly())
  expect(after.heap[8]?.length).toBe(3)
  expect((after.heap[7]?.length ?? 0) + (after.heap[9]?.length ?? 0)).toBe(1)
})

test('a mote waits its moment before it moves', () => {
  const waiting = { ...dropping(2, 100, false), wait: 0.5 }
  const after = advance({ ...empty(), motes: [waiting] }, SIZE, 0.1, evenly())
  expect(after.motes[0]?.y).toBe(100)
  expect(Math.round((after.motes[0]?.wait ?? 0) * 10)).toBe(4)
})

test('the scene paints the heap two pieces to a cell and the motes in flight, on no ground elsewhere', () => {
  const heap = empty().heap.map((stack, column) => (column === 0 ? [0x111111] : column === 1 ? [0x111111, 0x222222] : stack))
  const cells = scene({ motes: [dropping(10, CELL.height * 2 + 1, false, 0xabcdef)], heap, water: 0 }, SIZE)
  expect(cells.length).toBe(SIZE.columns * SIZE.rows * 3)
  const at = (column: number, row: number) => Array.from(cells.slice((row * SIZE.columns + column) * 3, (row * SIZE.columns + column) * 3 + 3))
  // One piece: the lower half of the cell at the foot. Two: the upper half's colour over the lower's.
  expect(at(0, SIZE.rows - 1)).toEqual([LOWER, 0x111111, DEFAULT])
  expect(at(1, SIZE.rows - 1)).toEqual([UPPER, 0x222222, 0x111111])
  // The mote in flight, in its cell, in its colour.
  expect(at(10, 2)[1]).toBe(0xabcdef)
  expect(at(10, 2)[2]).toBe(DEFAULT)
  // Everywhere else a blank on no ground, which paints nothing.
  expect(at(15, 5)).toEqual([0x20, DEFAULT, DEFAULT])
})

test('what lies at the window\'s foot piles to the window\'s top and no higher: a piece or a drop that comes down on a full window is gone', () => {
  const TOP = SIZE.rows * 2
  const tall = (pieces: number) => empty().heap.map(() => Array.from({ length: pieces }, () => 1))
  const snowOn = (heap: number[][]) => advance({ ...empty(), heap, motes: [dropping(5, FOOT, true)] }, SIZE, 0.05, evenly())
  const piecesOf = (under: Under) => under.heap.reduce((sum, stack) => sum + stack.length, 0)
  // Well past half the window, a piece still lands.
  expect(piecesOf(snowOn(tall(TOP - 1)))).toBe((TOP - 1) * SIZE.columns + 1)
  const full = snowOn(tall(TOP))
  expect(piecesOf(full)).toBe(TOP * SIZE.columns)
  expect(full.motes).toEqual([])
  const brim = TOP * SIZE.columns * DROPS_PER_PIECE
  const rain: Mote = { ...dropping(5, FOOT, true), kind: 'rain' }
  expect(advance({ ...empty(), water: brim - 1, motes: [rain] }, SIZE, 0.05, evenly()).water).toBe(brim)
  expect(advance({ ...empty(), water: brim, motes: [rain] }, SIZE, 0.05, evenly()).water).toBe(brim)
})

test('each kind of mote is set to pile or not, on its own', () => {
  expect(MOTE_KINDS).toEqual(['snow', 'rain', 'hail', 'leaf'])
  expect(withPiling(['snow'], 'hail', true)).toEqual(['snow', 'hail'])
  expect(withPiling(['snow', 'hail'], 'snow', false)).toEqual(['hail'])
  expect(withPiling(['snow'], 'snow', true)).toEqual(['snow'])
  expect(withPiling([], 'snow', false)).toEqual([])
})

test('a kind of mote is one of those there are, whatever is typed', () => {
  expect(moteKindNamed('snow')).toBe('snow')
  expect(moteKindNamed('leaf')).toBe('leaf')
  expect(moteKindNamed('confetti')).toBe(null)
  expect(moteKindNamed('constructor')).toBe(null)
})

test('rain comes down fast from above the window, spread evenly across it, and hail a little slower', () => {
  const rain = motesOf('rain', SIZE, 200, false, evenly())
  const hail = motesOf('hail', SIZE, 200, true, evenly())
  const width = SIZE.columns * CELL.width
  const mean = (motes: Mote[]) => motes.reduce((sum, mote) => sum + mote.vy, 0) / motes.length
  expect(rain.every(mote => mote.kind === 'rain' && mote.y <= 0 && mote.vy > 0)).toBe(true)
  expect(mean(rain)).toBeGreaterThan(mean(hail))
  expect(mean(hail)).toBeGreaterThan(mean(snowMotes(SIZE, 200, true, evenly())))
  const halves = [0, 1].map(half => rain.filter(mote => Math.floor((mote.x / width) * 2) === half).length)
  expect(Math.min(...halves)).toBeGreaterThan(70)
})

test('leaves blow in from the left edge at every height, and across', () => {
  const leaves = motesOf('leaf', SIZE, 100, false, evenly())
  const height = SIZE.rows * CELL.height
  expect(leaves.every(mote => mote.kind === 'leaf' && mote.x <= 0 && mote.vx > 0)).toBe(true)
  const halves = [0, 1].map(half => leaves.filter(mote => Math.floor((mote.y / height) * 2) === half).length)
  expect(Math.min(...halves)).toBeGreaterThan(25)
})

test('a mote blown out of the window by its side is gone', () => {
  const width = SIZE.columns * CELL.width
  const leaf: Mote = { ...dropping(0, 50, false), kind: 'leaf', x: width + CELL.width * 3, vx: 300, vy: 10 }
  expect(advance({ ...empty(), motes: [leaf] }, SIZE, 0.1, evenly()).motes).toEqual([])
})

test('lightning strikes from the top of the window down, a cell or so aside at each row, and is gone in a moment', () => {
  const bolt = struck(SIZE, evenly())
  const rows = bolt.cells.map(([, row]) => row)
  expect(rows[0]).toBe(0)
  expect(Math.max(...rows)).toBeGreaterThan(SIZE.rows / 3)
  // Each row from the top to its end has a cell of the bolt, beside the one above.
  const main = bolt.cells.filter((_, index) => index === 0 || (bolt.cells[index]?.[1] ?? 0) === (bolt.cells[index - 1]?.[1] ?? 0) + 1 || (bolt.cells[index]?.[1] ?? 0) === (bolt.cells[index - 1]?.[1] ?? 0))
  expect(main.length).toBeGreaterThan(SIZE.rows / 3)
  for (const [column, row] of bolt.cells) {
    expect(column).toBeGreaterThanOrEqual(0)
    expect(column).toBeLessThan(SIZE.columns)
    expect(row).toBeLessThan(SIZE.rows)
  }
  let sky: Sky = { ...CLEAR_SKY, bolt }
  for (let tick = 0; tick < bolt.ticksLeft; tick += 1) {
    sky = skyAfter(sky)
  }
  expect(sky.bolt).toBe(null)
})

test('as lightning strikes, every blank of the window flashes; then the bolt alone is left, and then nothing', () => {
  const bolt = struck(SIZE, evenly())
  const grounds = (cells: Uint32Array) => Array.from({ length: cells.length / 3 }, (_, cell) => cells[cell * 3 + 2])
  const flashing = scene(empty(), SIZE, { ...CLEAR_SKY, bolt }, 0)
  expect(grounds(flashing).every(ground => ground !== DEFAULT)).toBe(true)
  const after = scene(empty(), SIZE, { ...CLEAR_SKY, bolt: { ...bolt, ticksLeft: 1 } }, 0)
  expect(grounds(after).every(ground => ground === DEFAULT)).toBe(true)
  const [column, row] = bolt.cells[0] ?? [0, 0]
  expect(after[(row * SIZE.columns + column) * 3]).not.toBe(0x20)
  expect(Array.from(scene(empty(), SIZE, CLEAR_SKY, 0))).toEqual(Array.from(scene(empty(), SIZE)))
})

test('fog lays a dim ground over part of the window and drifts; a rainbow arches over it in bands of colour, the same on both sides', () => {
  const wide = { columns: 60, rows: 24 }
  const blank = (): Under => ({ motes: [], heap: Array.from({ length: wide.columns }, () => []), water: 0 })
  const grounds = (cells: Uint32Array) => Array.from({ length: cells.length / 3 }, (_, cell) => cells[cell * 3 + 2])
  const fog = grounds(scene(blank(), wide, { ...CLEAR_SKY, fog: 100 }, 0))
  const foggy = fog.filter(ground => ground !== DEFAULT).length
  expect(foggy).toBeGreaterThan(wide.columns * wide.rows * 0.1)
  expect(foggy).toBeLessThan(wide.columns * wide.rows * 0.9)
  expect(grounds(scene(blank(), wide, { ...CLEAR_SKY, fog: 100 }, 40))).not.toEqual(fog)
  const bow = scene(blank(), wide, { ...CLEAR_SKY, rainbow: 100 }, 0)
  const colours = new Set<number>()
  for (let cell = 0; cell < wide.columns * wide.rows; cell += 1) {
    if (bow[cell * 3] !== 0x20) {
      colours.add(bow[cell * 3 + 1] ?? 0)
    }
  }
  expect(colours.size).toBeGreaterThanOrEqual(5)
  // The arch is the same on both sides of the middle.
  const at = (column: number, row: number) => bow[(row * wide.columns + column) * 3 + 1]
  for (const row of [4, 10, 16]) {
    for (const column of [3, 12, 20]) {
      expect(at(column, row)).toBe(at(wide.columns - 1 - column, row))
    }
  }
})

test('each weather lets its own motes fall for its while; a storm and thunder bring lightning, the rest none', () => {
  expect(WEATHERS).toEqual(['sunny', 'cloudy', 'snow', 'blizzard', 'rain', 'thunder', 'storm', 'hail', 'wind', 'fog', 'rainbow'])
  const through = (weather: (typeof WEATHERS)[number]) => {
    const random = evenly()
    const kinds = new Set<string>()
    let strikes = 0
    for (let tick = 0; tick < WEATHER_SECONDS[weather] * 24; tick += 1) {
      const fell = falling(weather, tick, SIZE, ['snow', 'hail'], random)
      fell.motes.forEach(mote => kinds.add(mote.kind))
      strikes += fell.isStruck ? 1 : 0
    }
    return { kinds: [...kinds].sort(), strikes }
  }
  expect(through('snow')).toEqual({ kinds: ['snow'], strikes: 0 })
  expect(through('rain')).toEqual({ kinds: ['rain'], strikes: 0 })
  expect(through('hail')).toEqual({ kinds: ['hail'], strikes: 0 })
  expect(through('wind')).toEqual({ kinds: ['leaf'], strikes: 0 })
  expect(through('fog')).toEqual({ kinds: [], strikes: 0 })
  expect(through('rainbow')).toEqual({ kinds: [], strikes: 0 })
  expect(through('thunder').kinds).toEqual([])
  expect(through('thunder').strikes).toBeGreaterThanOrEqual(2)
  expect(through('storm').kinds).toEqual(['leaf', 'rain'])
  expect(through('storm').strikes).toBeGreaterThanOrEqual(1)
  // What falls piles or not as its kind is set.
  expect(falling('snow', 0, SIZE, ['snow'], () => 0).motes.every(mote => mote.isPiling)).toBe(true)
  expect(falling('snow', 0, SIZE, [], () => 0).motes.every(mote => !mote.isPiling)).toBe(true)
})

test('a weather is one of those there are, whatever is typed', () => {
  expect(weatherNamed('storm')).toBe('storm')
  expect(weatherNamed('constructor')).toBe(null)
  expect(weatherNamed('')).toBe(null)
})

test('rain that piles is water: it joins no heap, and the water is so much the deeper', () => {
  const drop: Mote = { ...dropping(4, FOOT - 1, true, 0x4a90e2), kind: 'rain' }
  const after = advance({ ...empty(), motes: [drop, { ...drop, x: drop.x + CELL.width }] }, SIZE, 0.1, evenly())
  expect(after.motes).toEqual([])
  expect(after.heap.every(stack => stack.length === 0)).toBe(true)
  expect(after.water).toBe(2)
  // Rain that does not pile falls out of the window, and leaves no water.
  expect(advance({ ...empty(), motes: [{ ...drop, isPiling: false }] }, SIZE, 0.1, evenly()).water).toBe(0)
})

test('rain meets the water where its surface stands, above the foot of the window', () => {
  const deep = { ...empty(), water: 4 * SIZE.columns * DROPS_PER_PIECE }
  const drop: Mote = { ...dropping(4, FOOT - CELL.height * 2 - 1, true), kind: 'rain' }
  expect(advance({ ...deep, motes: [drop] }, SIZE, 0.01, evenly()).water).toBe(deep.water + 1)
  expect(advance({ ...empty(), motes: [drop] }, SIZE, 0.01, evenly()).water).toBe(0)
})

test('water lies level across the window, from the foot up, and the heap stands in it', () => {
  const twoDeep = 2 * SIZE.columns * DROPS_PER_PIECE
  const heap = empty().heap.map((stack, column) => (column === 3 ? [0x111111] : stack))
  const cells = scene({ motes: [], heap, water: twoDeep }, SIZE, CLEAR_SKY, 0)
  const at = (column: number, row: number) => Array.from(cells.slice((row * SIZE.columns + column) * 3, (row * SIZE.columns + column) * 3 + 3))
  // Every column's lowest cell is under water, both halves of it.
  for (let column = 0; column < SIZE.columns; column += 1) {
    const [glyph, colour, ground] = at(column, SIZE.rows - 1)
    expect(glyph).toBe(UPPER)
    expect(colour).not.toBe(DEFAULT)
    expect(ground).not.toBe(DEFAULT)
  }
  // The piece of the heap lies at the bottom of its column, the water over it.
  expect(at(3, SIZE.rows - 1)[2]).toBe(0x111111)
  expect(at(4, SIZE.rows - 1)[2]).not.toBe(0x111111)
  // Well above the surface nothing is painted.
  expect(at(0, SIZE.rows - 4)).toEqual([0x20, DEFAULT, DEFAULT])
  // With no water the foot of the window is dry.
  expect(Array.from(scene(empty(), SIZE)).slice(-3)).toEqual([0x20, DEFAULT, DEFAULT])
})

test('the water\'s surface ripples: it stands a little higher here and lower there, and moves from tick to tick', () => {
  const wide = { columns: 60, rows: 12 }
  const water = 5 * wide.columns * DROPS_PER_PIECE
  const pool = (tick: number) => Array.from(scene({ motes: [], heap: Array.from({ length: wide.columns }, () => []), water }, wide, CLEAR_SKY, tick))
  expect(pool(8)).not.toEqual(pool(0))
})

test('a blizzard is snow, far more of it than a snowfall, driven hard aslant and falling faster', () => {
  const through = (weather: 'snow' | 'blizzard') => {
    const random = evenly()
    const motes: Mote[] = []
    for (let tick = 0; tick < 48; tick += 1) {
      motes.push(...falling(weather, tick, SIZE, ['snow'], random).motes)
    }
    return motes
  }
  const snowfall = through('snow')
  const blizzard = through('blizzard')
  expect(blizzard.every(mote => mote.kind === 'snow')).toBe(true)
  expect(blizzard.length).toBeGreaterThan(snowfall.length * 3)
  expect(blizzard.every(mote => mote.vx < -150)).toBe(true)
  const mean = (motes: Mote[]) => motes.reduce((sum, mote) => sum + mote.vy, 0) / motes.length
  expect(mean(blizzard)).toBeGreaterThan(mean(snowfall))
  // It comes in from beyond the window's right edge too, to reach its right side as it is driven left.
  expect(blizzard.some(mote => mote.x > SIZE.columns * CELL.width)).toBe(true)
})

test('snow driven by the wind keeps going the wind\'s way as it sways', () => {
  const driven: Mote = { ...dropping(10, 20, false), vx: -300, flutter: 2 }
  const once = advance({ ...empty(), motes: [driven] }, SIZE, 0.1, evenly())
  const twice = advance(once, SIZE, 0.1, evenly())
  expect(once.motes[0]?.vx).toBe(-300)
  expect(twice.motes[0]?.x).toBeLessThan(driven.x - 40)
})

test('a mote beyond the window\'s side that is blowing in is kept, to come into the window', () => {
  const width = SIZE.columns * CELL.width
  const coming: Mote = { ...dropping(0, 20, false), x: width * 1.8, vx: -300 }
  const after = advance({ ...empty(), motes: [coming] }, SIZE, 0.1, evenly())
  expect(after.motes.length).toBe(1)
  expect(after.motes[0]?.x).toBeLessThan(coming.x)
})

test('a mote that reaches the foot beside the window, not in it, lands on no column', () => {
  const width = SIZE.columns * CELL.width
  const beside: Mote = { ...dropping(0, FOOT - 1, true), x: width + CELL.width * 2, vx: -10 }
  const after = advance({ ...empty(), motes: [beside] }, SIZE, 0.1, evenly())
  expect(after.motes).toEqual([])
  expect(after.heap.every(stack => stack.length === 0)).toBe(true)
  const rain: Mote = { ...beside, kind: 'rain' }
  expect(advance({ ...empty(), motes: [rain] }, SIZE, 0.1, evenly()).water).toBe(0)
})

test('a rainbow is a wide, shallow arch over the conversation: wider than it is tall, and nothing of it under the conversation\'s foot', () => {
  for (const size of [{ columns: 67, rows: 31 }, { columns: 128, rows: 31 }]) {
    const bow = scene({ motes: [], heap: Array.from({ length: size.columns }, () => []), water: 0 }, size, { ...CLEAR_SKY, rainbow: 100 }, 0)
    const painted: [number, number][] = []
    for (let row = 0; row < size.rows; row += 1) {
      for (let column = 0; column < size.columns; column += 1) {
        if (bow[(row * size.columns + column) * 3] !== 0x20) {
          painted.push([column, row])
        }
      }
    }
    const rows = painted.map(([, row]) => row)
    const columns = painted.map(([column]) => column)
    const tall = (Math.max(...rows) - Math.min(...rows) + 1) * CELL.height
    const wide = (Math.max(...columns) - Math.min(...columns) + 1) * CELL.width
    expect(wide).toBeGreaterThan(size.columns * CELL.width * 0.8)
    expect(tall).toBeLessThan(wide * 0.45)
    // The rows under the conversation (the band, the prompt, the status lines) are left alone.
    expect(Math.max(...rows)).toBeLessThan(size.rows - 9)
    // Its feet stand apart: at its lowest row the arch is at the window's sides, not its middle.
    const lowest = painted.filter(([, row]) => row === Math.max(...rows)).map(([column]) => column)
    expect(lowest.every(column => column < size.columns * 0.3 || column > size.columns * 0.7)).toBe(true)
  }
})

// A window with nothing lying in it, under a sky, and the cells of it that something is drawn in.
const ROOMY = { columns: 60, rows: 30 }
const FOOT_ROWS = 9
const skyOver = (sky: Sky, tick = 0) => scene({ motes: [], heap: Array.from({ length: ROOMY.columns }, () => []), water: 0 }, ROOMY, sky, tick)
const drawn = (cells: Uint32Array) => {
  const found: { column: number; row: number; colour: number }[] = []
  for (let row = 0; row < ROOMY.rows; row += 1) {
    for (let column = 0; column < ROOMY.columns; column += 1) {
      const from = (row * ROOMY.columns + column) * 3
      if (cells[from] !== 0x20 || cells[from + 2] !== DEFAULT) {
        found.push({ column, row, colour: cells[from + 1] ?? DEFAULT })
      }
    }
  }
  return found
}

test('what stands in the sky stands for its weather\'s while, the longer of two that bring the same, and the sky is clear when all of it is gone', () => {
  const whileOf = (weather: (typeof WEATHERS)[number]) => WEATHER_SECONDS[weather] * UNDER_TICKS_PER_SECOND
  expect(isClear(CLEAR_SKY)).toBe(true)
  expect(skyUnder(CLEAR_SKY, 'sunny')).toEqual({ ...CLEAR_SKY, sun: whileOf('sunny') })
  expect(skyUnder(CLEAR_SKY, 'cloudy')).toEqual({ ...CLEAR_SKY, clouds: whileOf('cloudy') })
  expect(skyUnder(CLEAR_SKY, 'snow')).toEqual({ ...CLEAR_SKY, snowman: whileOf('snow') })
  expect(skyUnder(CLEAR_SKY, 'fog')).toEqual({ ...CLEAR_SKY, fog: whileOf('fog') })
  expect(skyUnder(CLEAR_SKY, 'blizzard')).toEqual({ ...CLEAR_SKY, fog: whileOf('blizzard') })
  expect(skyUnder(CLEAR_SKY, 'rainbow')).toEqual({ ...CLEAR_SKY, rainbow: whileOf('rainbow') })
  expect(skyUnder(CLEAR_SKY, 'rain')).toEqual(CLEAR_SKY)
  expect(skyUnder({ ...CLEAR_SKY, fog: 9999 }, 'fog').fog).toBe(9999)
  let sky = skyUnder(CLEAR_SKY, 'sunny')
  expect(isClear(sky)).toBe(false)
  expect(skyAfter(skyUnder(CLEAR_SKY, 'snow')).snowman).toBe(whileOf('snow') - 1)
  for (let tick = 0; tick < whileOf('sunny'); tick += 1) {
    sky = skyAfter(sky)
  }
  expect(isClear(sky)).toBe(true)
})

test('a snowman stands faint at the conversation\'s foot on the right while it snows, and fades as the snow ends', () => {
  expect(drawn(skyOver(CLEAR_SKY))).toEqual([])
  const there = drawn(skyOver({ ...CLEAR_SKY, snowman: 100 }))
  expect(there.length).toBeGreaterThan(20)
  for (const { column, row, colour } of there) {
    expect(column).toBeGreaterThanOrEqual(ROOMY.columns - 16)
    expect(row).toBeGreaterThanOrEqual(ROOMY.rows - FOOT_ROWS - 7)
    expect(row).toBeLessThan(ROOMY.rows - FOOT_ROWS)
    // Faint: no ink of it is bright.
    expect(Math.max((colour >> 16) & 0xff, (colour >> 8) & 0xff, colour & 0xff)).toBeLessThan(0xc0)
  }
  const brightness = (cells: Uint32Array) => drawn(cells).reduce((sum, { colour }) => sum + ((colour >> 16) & 0xff), 0)
  expect(brightness(skyOver({ ...CLEAR_SKY, snowman: 2 }))).toBeLessThan(brightness(skyOver({ ...CLEAR_SKY, snowman: 100 })))
})

test('the snowman looks to one side and the other for a while each, and blinks now and then; only its eyes move', () => {
  const ticks = Array.from({ length: 600 }, (_, tick) => tick)
  const firstOf = (gaze: ReturnType<typeof gazeAt>) => ticks.find(tick => gazeAt(tick) === gaze) ?? -1
  const left = firstOf('left')
  const right = firstOf('right')
  const shut = firstOf('shut')
  expect(Math.min(left, right, shut)).toBeGreaterThanOrEqual(0)
  // A look is held: far fewer changes than ticks.
  const changes = ticks.filter(tick => tick > 0 && gazeAt(tick) !== gazeAt(tick - 1)).length
  expect(changes).toBeLessThan(60)
  expect(changes).toBeGreaterThan(6)
  const sky = { ...CLEAR_SKY, snowman: 100 }
  const rowsThatDiffer = (one: Uint32Array, other: Uint32Array) => {
    const rows = new Set<number>()
    one.forEach((value, index) => {
      if (value !== other[index]) {
        rows.add(Math.floor(index / 3 / ROOMY.columns))
      }
    })
    return rows.size
  }
  expect(rowsThatDiffer(skyOver(sky, left), skyOver(sky, right))).toBe(1)
  expect(rowsThatDiffer(skyOver(sky, left), skyOver(sky, shut))).toBe(1)
})

test('the sun stands at the window\'s top on the right, and its rays turn', () => {
  const sky = { ...CLEAR_SKY, sun: 100 }
  const there = drawn(skyOver(sky, 0))
  expect(there.length).toBeGreaterThan(15)
  for (const { column, row } of there) {
    expect(column).toBeGreaterThan(ROOMY.columns / 2)
    expect(row).toBeLessThan(11)
  }
  expect(ticksApart(sky, 12)).toBe(true)
})

test('clouds drift across the window\'s top, several of them over its width', () => {
  const sky = { ...CLEAR_SKY, clouds: 100 }
  const there = drawn(skyOver(sky, 0))
  expect(there.length).toBeGreaterThan(30)
  for (const { row } of there) {
    expect(row).toBeLessThan(ROOMY.rows / 3)
  }
  const columns = there.map(({ column }) => column)
  expect(Math.max(...columns) - Math.min(...columns)).toBeGreaterThan(ROOMY.columns / 2)
  expect(ticksApart(sky, 48)).toBe(true)
})

// Whether what stands in a sky is drawn otherwise so many ticks on.
function ticksApart(sky: Sky, ticks: number) {
  const one = skyOver(sky, 0)
  const other = skyOver(sky, ticks)
  return one.some((value, index) => value !== other[index])
}

test('snow falls behind the snowman: a flake over it leaves it whole', () => {
  const sky = { ...CLEAR_SKY, snowman: 100 }
  const alone = skyOver(sky)
  const body = drawn(alone)[10]
  if (body === undefined) {
    throw new Error('no snowman')
  }
  const flake = dropping(body.column, body.row * CELL.height + 1, false)
  const snowed = scene({ motes: [flake], heap: Array.from({ length: ROOMY.columns }, () => []), water: 0 }, ROOMY, sky, 0)
  expect(snowed).toEqual(alone)
})

// What stands in a sky at a time of day, in a window with nothing lying in it.
const skyAt = (sky: Sky, daytime: Daytime, tick = 0) => scene({ motes: [], heap: Array.from({ length: ROOMY.columns }, () => []), water: 0 }, ROOMY, sky, tick, daytime)
const red = (colour: number) => (colour >> 16) & 0xff
const green = (colour: number) => (colour >> 8) & 0xff
const blue = (colour: number) => colour & 0xff
const middleOf = (cells: Uint32Array) => {
  const there = drawn(cells)
  return { column: there.reduce((sum, { column }) => sum + column, 0) / there.length, row: there.reduce((sum, { row }) => sum + row, 0) / there.length }
}

test('the day has four times, told from the hour: morning, noon, evening and night', () => {
  expect(DAYTIMES).toEqual(['morning', 'noon', 'evening', 'night'])
  expect([5, 7, 9].map(daytimeAt)).toEqual(['morning', 'morning', 'morning'])
  expect([10, 12, 15].map(daytimeAt)).toEqual(['noon', 'noon', 'noon'])
  expect([16, 17, 18].map(daytimeAt)).toEqual(['evening', 'evening', 'evening'])
  expect([19, 23, 0, 4].map(daytimeAt)).toEqual(['night', 'night', 'night', 'night'])
  expect(daytimeNamed('evening')).toBe('evening')
  expect(daytimeNamed('auto')).toBe(null)
  expect(daytimeNamed('constructor')).toBe(null)
})

test('the sun crosses the window with the day: low on the left in the morning, high at noon, low on the right and red in the evening', () => {
  const sky = { ...CLEAR_SKY, sun: 100 }
  const morning = middleOf(skyAt(sky, 'morning'))
  const noon = middleOf(skyAt(sky, 'noon'))
  const evening = middleOf(skyAt(sky, 'evening'))
  expect(skyAt(sky, 'noon')).toEqual(skyOver(sky))
  expect(morning.column).toBeLessThan(ROOMY.columns / 2)
  expect(evening.column).toBeGreaterThan(ROOMY.columns / 2)
  expect(morning.row).toBeGreaterThan(noon.row + 2)
  expect(evening.row).toBeGreaterThan(noon.row + 2)
  // Nothing of it under the conversation's foot.
  for (const { row } of [...drawn(skyAt(sky, 'morning')), ...drawn(skyAt(sky, 'evening'))]) {
    expect(row).toBeLessThan(ROOMY.rows - FOOT_ROWS)
  }
  const greenOf = (cells: Uint32Array) => drawn(cells).reduce((sum, { colour }) => sum + green(colour), 0) / drawn(cells).length
  expect(greenOf(skyAt(sky, 'evening'))).toBeLessThan(greenOf(skyAt(sky, 'noon')) - 30)
})

test('on a clear night a pale moon stands for the sun, with no rays, and stars twinkle over the window', () => {
  const sky = { ...CLEAR_SKY, sun: 100 }
  const night = drawn(skyAt(sky, 'night'))
  // The moon is made of pieces, pale and a little blue; the stars are glyphs.
  const cells = skyAt(sky, 'night')
  const glyphAt = ({ column, row }: { column: number; row: number }) => cells[(row * ROOMY.columns + column) * 3]
  const moon = night.filter(one => glyphAt(one) === UPPER || glyphAt(one) === LOWER)
  const stars = night.filter(one => glyphAt(one) !== UPPER && glyphAt(one) !== LOWER)
  expect(moon.length).toBeGreaterThan(6)
  expect(moon.length).toBeLessThan(drawn(skyAt(sky, 'noon')).length)
  for (const { colour } of moon) {
    expect(blue(colour)).toBeGreaterThanOrEqual(red(colour))
  }
  expect(stars.length).toBeGreaterThan(8)
  const columns = stars.map(({ column }) => column)
  expect(Math.max(...columns) - Math.min(...columns)).toBeGreaterThan(ROOMY.columns / 2)
  for (const { row } of stars) {
    expect(row).toBeLessThan(ROOMY.rows - FOOT_ROWS)
  }
  // They twinkle: some of them are drawn otherwise a while on, and each stays where it is.
  const later = drawn(skyAt(sky, 'night', 40)).filter(one => !moon.some(piece => piece.column === one.column && piece.row === one.row))
  expect(later.map(({ column, row }) => `${column},${row}`).every(place => stars.some(({ column, row }) => `${column},${row}` === place))).toBe(true)
  expect(skyAt(sky, 'night', 40)).not.toEqual(cells)
})

test('clouds take the colour of the hour: lit at noon, warm in the evening, dark at night', () => {
  const sky = { ...CLEAR_SKY, clouds: 100 }
  const mean = (daytime: Daytime, channel: (colour: number) => number) => {
    const there = drawn(skyAt(sky, daytime))
    return there.reduce((sum, { colour }) => sum + channel(colour), 0) / there.length
  }
  expect(skyAt(sky, 'noon')).toEqual(skyOver(sky))
  expect(mean('night', green)).toBeLessThan(mean('noon', green) - 30)
  expect(mean('evening', red)).toBeGreaterThan(mean('evening', blue) + 30)
  expect(mean('morning', green)).toBeGreaterThan(mean('noon', green))
  // The same clouds in the same places, whatever the hour.
  const places = (daytime: Daytime) => drawn(skyAt(sky, daytime)).map(({ column, row }) => `${column},${row}`)
  expect(places('night')).toEqual(places('noon'))
})
