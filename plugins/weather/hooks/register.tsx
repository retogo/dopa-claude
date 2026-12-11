import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import { CLEAR_SKY, DAYTIMES, MOTE_KINDS, UNDER_TICKS_PER_SECOND, WEATHERS, WEATHER_SECONDS, advance, daytimeAt, daytimeNamed, falling, isClear, moteKindNamed, scene, skyAfter, skyUnder, struck, weatherNamed, withPiling } from './under'
import type { Daytime, MoteKind, Sky, Under, Weather } from './under'

const COMMAND = 'weather'
const STORE_KEY = 'piling'
const DAYTIME_KEY = 'daytime'
const AUTO = 'auto'
const MS_PER_SECOND = 1000
const USAGE = `/weather <${WEATHERS.join('|')}> | /weather time [${DAYTIMES.join('|')}|${AUTO}] | /weather pile [${MOTE_KINDS.join('|')}] [on|off] | /weather sweep`
// Punctuation typed after a command's word, which is not part of it.
const TRAILING_MARKS = /[:：;；,、.。]+$/

const heap = atom({ plugin: 'weather', key: 'heap' } as const, [])
const water = atom({ plugin: 'weather', key: 'water' } as const, 0)

// The motes and the sky: what the weathers let fly and fall in the layer under the interface, over the
// whole window and behind what is written there. Each kind of mote piles at the window's foot or falls out of the
// window, as the person set it; what piles lies in one heap, kept so that it stands through a reload of the mod's
// code.
let under: Under = { motes: [], heap: [], water: 0 }
let sky: Sky = CLEAR_SKY
// The weathers under way, each with the tick of its while it has come to.
let weathers: { weather: Weather; tick: number }[] = []
// The kinds that pile until the person sets them, and as the person last set them.
const PILING_AT_FIRST: readonly MoteKind[] = ['snow', 'hail']
let piling: readonly MoteKind[] = PILING_AT_FIRST
// The time of day the sky is drawn at: the person's choice, or else the hour's.
let daytime: Daytime = 'noon'
// The window's size, as the layer under the interface was last told it.
let windowSize: { columns: number; rows: number } | null = null
let timer: Timer | null = null
let tick = 0
let ticksSinceKept = 0
const UNDERLAY = 'site:underlay'
const MOTES = 'motes'
const TICK_MS = MS_PER_SECOND / UNDER_TICKS_PER_SECOND
// Still water is drawn again once in so many ticks.
const RIPPLE_EVERY_TICKS = 4
const MOTE_NAMES: Record<MoteKind, string> = { snow: '雪', rain: '雨', hail: 'あられ', leaf: '木の葉' }
const DAYTIME_NAMES: Record<Daytime, string> = { morning: '朝', noon: '昼', evening: '夕方', night: '夜' }
const WEATHER_NAMES: Record<Weather, string> = { sunny: '晴れ', cloudy: '曇り', snow: '雪', blizzard: '吹雪', rain: '雨', thunder: '雷', storm: '嵐', hail: 'あられ', wind: '風', fog: '霧', rainbow: '虹' }

// Cells as a Raster takes them. They are turned to text a stretch at a time: a screen's worth at once is more than a
// call takes as arguments.
const PACK_BYTES = 8192

const packed = (cells: Uint32Array) => {
  const bytes = new Uint8Array(cells.buffer)
  let text = ''
  for (let from = 0; from < bytes.length; from += PACK_BYTES) {
    text += String.fromCharCode(...bytes.subarray(from, from + PACK_BYTES))
  }
  return btoa(text)
}

// The heap as wide as the window: columns the window lost are dropped, and new ones stand empty.
const fitted = (stacks: readonly number[][], columns: number) => Array.from({ length: columns }, (_, column) => stacks[column] ?? [])

const cellsOf = (size: { columns: number; rows: number }) => packed(scene({ ...under, heap: fitted(under.heap, size.columns) }, size, sky, tick, daytime))

// Keeps what lies at the window's foot, to stand through a reload.
const keepLying = async ($: EngineInterface) => {
  const lying = under
  await update($, heap, () => lying.heap)
  await update($, water, () => lying.water)
}

// The kinds that pile as they were last kept: every session of this person's keeps them in one place.
const keptPiling = async ($: EngineInterface) => ((await $.store.get(STORE_KEY)) as MoteKind[] | undefined) ?? PILING_AT_FIRST

const step = async ($: EngineInterface) => {
  const size = windowSize
  if (size === null) {
    return
  }
  tick += 1
  if (under.motes.length === 0 && weathers.length === 0 && sky === CLEAR_SKY && tick % RIPPLE_EVERY_TICKS !== 0) {
    // With nothing in flight only the water's ripples move, and those slowly.
    return
  }
  for (const one of weathers) {
    const fell = falling(one.weather, one.tick, size, piling, Math.random)
    under.motes.push(...fell.motes)
    if (fell.isStruck) {
      sky = { ...sky, bolt: struck(size, Math.random) }
    }
    one.tick += 1
  }
  weathers = weathers.filter(one => one.tick < WEATHER_SECONDS[one.weather] * UNDER_TICKS_PER_SECOND)
  const before = under
  under = advance({ ...under, heap: fitted(under.heap, size.columns) }, size, 1 / UNDER_TICKS_PER_SECOND, Math.random)
  ticksSinceKept += 1
  const isAtRest = under.motes.length === 0 && weathers.length === 0 && isClear(sky)
  if ((under.water !== before.water || under.heap.some((stack, column) => stack !== before.heap[column])) && ticksSinceKept >= UNDER_TICKS_PER_SECOND) {
    // What lies there is kept as it grows, a second apart at the most.
    ticksSinceKept = 0
    await keepLying($)
  }
  await $.ui.blit({ requestId: UNDERLAY, key: MOTES, cells: cellsOf(size) })
  const after = skyAfter(sky)
  sky = isClear(after) ? CLEAR_SKY : after
  if (isAtRest && under.water === 0) {
    // With water lying there the layer moves on, for its ripples.
    await keepLying($)
    timer?.cancel()
    timer = null
  }
}

// The time of day the person chose, kept for every session of theirs; none where the hour decides.
const keptDaytime = async ($: EngineInterface) => ((await $.store.get(DAYTIME_KEY)) as Daytime | undefined) ?? null

// The time of day as it stands now: the one chosen, or else the one the clock's hour falls in.
const daytimeNow = async ($: EngineInterface) => (await keptDaytime($)) ?? daytimeAt(new Date(await $.clock.now()).getHours())

// Sets the layer moving, with the kinds that pile and the time of day as they are now.
const run = async ($: EngineInterface) => {
  piling = await keptPiling($)
  daytime = await daytimeNow($)
  timer ??= $.clock.every(TICK_MS, () => void step($))
}

// Brings a weather on for its while: what it lets fall comes tick by tick, and what it stands in the sky stands there.
const bring = async ($: EngineInterface, weather: Weather) => {
  weathers.push({ weather, tick: 0 })
  sky = skyUnder(sky, weather)
  await run($)
}

const told = (kinds: readonly MoteKind[]) => MOTE_KINDS.map(one => `${MOTE_NAMES[one]}（${one}）: ${kinds.includes(one) ? '積もる' : '積もらない'}`).join(' / ')

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: COMMAND, description: '天気: 文字の後ろに雪・雨・雷などを降らせる。降ったものは下に積もる', argumentHint: `<${WEATHERS.join('|')}> | time [時間帯] | pile [種類] [on|off] | sweep` })
    under = { motes: under.motes, heap: await read($, heap), water: await read($, water) }
    if (under.water > 0) {
      // Water kept from before the mod's code was loaded anew ripples on.
      await run($)
    }
    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const [verb = '', name = '', extra = ''] = e.args
      .split(/\s+/)
      .map(word => word.replace(TRAILING_MARKS, ''))
      .filter(word => word !== '')
    if (verb === 'pile') {
      const kind = moteKindNamed(name)
      if (kind === null || (extra !== 'on' && extra !== 'off')) {
        return { text: `${told(await keptPiling($))}（/weather pile <${MOTE_KINDS.join('|')}> <on|off> で切り替え、/weather sweep で山を消す）` }
      }
      piling = withPiling(await keptPiling($), kind, extra === 'on')
      await $.store.set(STORE_KEY, piling)
      return { text: told(piling) }
    }
    if (verb === 'time') {
      const chosen = daytimeNamed(name)
      if (chosen === null && name !== AUTO) {
        const kept = await keptDaytime($)
        return { text: `時間帯: ${DAYTIME_NAMES[await daytimeNow($)]}（${kept === null ? '時刻に合わせて自動' : '固定'}）。/weather time <${DAYTIMES.join('|')}|${AUTO}> で切り替え` }
      }
      if (chosen === null) {
        await $.store.delete(DAYTIME_KEY)
      } else {
        await $.store.set(DAYTIME_KEY, chosen)
      }
      daytime = await daytimeNow($)
      return { text: chosen === null ? `時間帯を時刻に合わせます（いまは${DAYTIME_NAMES[daytime]}）。` : `時間帯を「${DAYTIME_NAMES[chosen]}」に固定しました。` }
    }
    if (verb === 'sweep') {
      under = { motes: under.motes, heap: [], water: 0 }
      await keepLying($)
      if (windowSize !== null) {
        await $.ui.blit({ requestId: UNDERLAY, key: MOTES, cells: cellsOf(windowSize) })
      }
      return { text: '積もった山と水を消しました。' }
    }
    const weather = weatherNamed(verb)
    if (weather === null) {
      return { text: `天候: ${WEATHERS.map(one => `${WEATHER_NAMES[one]}（${one}）`).join('、')}。${USAGE}` }
    }
    await bring($, weather)
    return { text: `${WEATHER_NAMES[weather]}（${DAYTIME_NAMES[daytime]}、${WEATHER_SECONDS[weather]} 秒）。` }
  })

  // The layer under the interface: the motes, the sky and the heap over the whole window. It is drawn once for a
  // window's size, and what moves is repainted into what was drawn here.
  on('ui.render', { component: 'Underlay' }, ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const size = { columns: e.props.columns, rows: e.props.rows }
    windowSize = size
    const { Box, Raster } = $.ui.resolve(e)
    return (
      <Box>
        <Box position="absolute" top={0} left={0}>
          <Raster key={MOTES} columns={size.columns} rows={size.rows} cells={cellsOf(size)} />
        </Box>
      </Box>
    )
  })
}
