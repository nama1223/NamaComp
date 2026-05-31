// Basic Standard MIDI File (SMF) importer → Score model.
//
// Scope (draft import — good enough to keep editing, not a perfect transcriber):
//  - quantises to a 64th-note grid (so whole … 64th durations round-trip; tuplets
//    and finer-than-64th are snapped to the grid)
//  - one voice per track (format 1) or per channel (format 0)
//  - chords = note-ons quantised to the same tick; overlapping notes are
//    truncated to keep each voice monophonic
//  - durations are decomposed into tied plain note values (no dots; ties within
//    a measure render, ties across a barline are kept in data but not drawn)
//  - uses the FIRST tempo / time-signature / key-signature found
//  - imported pitches are treated as written (part.transpose = 0)

import type {
  Clef,
  Duration,
  Measure,
  NoteElement,
  NoteValue,
  Part,
  Score,
  TimeSignature,
} from '../types/score'
import { makeNote, makeRest } from '../model/score'
import { midiToPitch } from '../model/pitch'

let _idCounter = 0
const rid = (): string => `imp_${Date.now().toString(36)}_${_idCounter++}`

// ── low-level byte readers ──────────────────────────────────────────────────
function readVlq(b: Uint8Array, pos: number): [number, number] {
  let v = 0
  let p = pos
  for (let i = 0; i < 5; i++) {
    const c = b[p++]
    v = (v << 7) | (c & 0x7f)
    if ((c & 0x80) === 0) break
  }
  return [v, p]
}
const read16 = (b: Uint8Array, p: number) => (b[p] << 8) | b[p + 1]
const read32 = (b: Uint8Array, p: number) =>
  ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0
const str4 = (b: Uint8Array, p: number) =>
  String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3])
const bytesToStr = (b: Uint8Array) =>
  String.fromCharCode(...Array.from(b)).replace(/[^\x20-\x7e]/g, '').trim()

interface RawNote {
  startTick: number
  endTick: number
  midi: number
  channel: number
}
interface ParsedTrack {
  name?: string
  notes: RawNote[]
}
interface GlobalMeta {
  tempoBpm?: number
  time?: TimeSignature
  fifths?: number
}

function closeNote(
  open: Map<number, { startTick: number }>,
  notes: RawNote[],
  channel: number,
  key: number,
  tick: number,
): void {
  const k = (channel << 8) | key
  const o = open.get(k)
  if (o) {
    if (tick > o.startTick)
      notes.push({ startTick: o.startTick, endTick: tick, midi: key, channel })
    open.delete(k)
  }
}

function parseTrack(
  b: Uint8Array,
  start: number,
  len: number,
  global: GlobalMeta,
): ParsedTrack {
  let p = start
  const end = start + len
  let tick = 0
  let running = 0
  const open = new Map<number, { startTick: number }>()
  const notes: RawNote[] = []
  let name: string | undefined

  while (p < end) {
    const [delta, np] = readVlq(b, p)
    p = np
    tick += delta
    let status = b[p]
    if (status & 0x80) p++
    else status = running // running status: reuse last, current byte is data
    if (status >= 0x80 && status < 0xf0) running = status

    if (status === 0xff) {
      // meta
      const metaType = b[p++]
      const [mlen, mp] = readVlq(b, p)
      p = mp
      const data = b.subarray(p, p + mlen)
      p += mlen
      if (metaType === 0x03 && tick === 0 && !name) name = bytesToStr(data)
      else if (metaType === 0x51 && data.length === 3) {
        const mpq = (data[0] << 16) | (data[1] << 8) | data[2]
        if (global.tempoBpm === undefined && mpq > 0)
          global.tempoBpm = Math.round(60000000 / mpq)
      } else if (metaType === 0x58 && data.length >= 2) {
        if (!global.time)
          global.time = { beats: data[0] || 4, beatType: Math.pow(2, data[1]) }
      } else if (metaType === 0x59 && data.length >= 1) {
        if (global.fifths === undefined) {
          let sf = data[0]
          if (sf > 127) sf -= 256
          global.fifths = sf
        }
      }
    } else if (status === 0xf0 || status === 0xf7) {
      const [slen, sp] = readVlq(b, p)
      p = sp + slen
    } else {
      const type = status & 0xf0
      const channel = status & 0x0f
      if (type === 0x90) {
        const key = b[p++]
        const vel = b[p++]
        if (vel > 0) open.set((channel << 8) | key, { startTick: tick })
        else closeNote(open, notes, channel, key, tick)
      } else if (type === 0x80) {
        const key = b[p++]
        p++ // velocity
        closeNote(open, notes, channel, key, tick)
      } else if (type === 0xc0 || type === 0xd0) {
        p += 1
      } else {
        p += 2 // 0xA0 / 0xB0 / 0xE0
      }
    }
  }
  return { name, notes }
}

// 64ths → note values (greedy, largest first).
const UNIT_TABLE: [number, NoteValue][] = [
  [64, 1],
  [32, 2],
  [16, 4],
  [8, 8],
  [4, 16],
  [2, 32],
  [1, 64],
]
function unitsToValues(n: number): NoteValue[] {
  const out: NoteValue[] = []
  let rem = n
  for (const [u, v] of UNIT_TABLE) {
    while (rem >= u && out.length < 256) {
      out.push(v)
      rem -= u
    }
  }
  return out
}

function guessClef(notes: RawNote[]): Clef {
  if (notes.length === 0) return 'treble'
  const avg = notes.reduce((s, n) => s + n.midi, 0) / notes.length
  return avg < 57 ? 'bass' : 'treble' // ~A3
}

const MAX_MEASURES = 1000

function notesToMeasures(
  notes: RawNote[],
  gridTicks: number,
  measureUnits: number,
): Measure[] {
  // Quantise to grid units (64ths).
  const q = notes.map((n) => {
    const start = Math.round(n.startTick / gridTicks)
    const end = Math.max(start + 1, Math.round(n.endTick / gridTicks))
    return { start, dur: end - start, midi: n.midi }
  })
  // Group note-ons at the same start into a chord.
  const byStart = new Map<number, { start: number; durs: number[]; midis: number[] }>()
  for (const n of q) {
    let c = byStart.get(n.start)
    if (!c) {
      c = { start: n.start, durs: [], midis: [] }
      byStart.set(n.start, c)
    }
    if (!c.midis.includes(n.midi)) c.midis.push(n.midi)
    c.durs.push(n.dur)
  }
  const chords = [...byStart.values()].sort((a, b) => a.start - b.start)

  // Contiguous note/rest sequence (monophonic: truncate to next chord).
  const seq: { rest: boolean; pitches: number[]; dur: number }[] = []
  let cursor = 0
  for (let i = 0; i < chords.length; i++) {
    const c = chords[i]
    if (c.start < cursor) continue // overlapped by the previous note → drop
    if (c.start > cursor)
      seq.push({ rest: true, pitches: [], dur: c.start - cursor })
    let dur = Math.min(...c.durs)
    const next = chords[i + 1]
    if (next && next.start > c.start && c.start + dur > next.start)
      dur = next.start - c.start
    if (dur < 1) dur = 1
    seq.push({ rest: false, pitches: c.midis, dur })
    cursor = c.start + dur
  }

  const measures: Measure[] = []
  const ensure = (mi: number) => {
    while (measures.length <= mi && measures.length < MAX_MEASURES)
      measures.push({ id: rid(), voices: [[]] })
  }
  let pos = 0
  for (const item of seq) {
    if (Math.floor(pos / measureUnits) >= MAX_MEASURES) break
    // Pieces this item breaks into (across measures + value decomposition).
    const pieces: { mi: number; value: NoteValue }[] = []
    let remaining = item.dur
    let p2 = pos
    while (remaining > 0) {
      const mi = Math.floor(p2 / measureUnits)
      const off = p2 - mi * measureUnits
      const space = measureUnits - off
      const take = Math.min(remaining, space)
      for (const v of unitsToValues(take)) pieces.push({ mi, value: v })
      remaining -= take
      p2 += take
    }
    pieces.forEach((pc, idx) => {
      ensure(pc.mi)
      if (pc.mi >= measures.length) return
      const dur: Duration = { value: pc.value, dots: 0 }
      if (item.rest) {
        measures[pc.mi].voices[0].push(makeRest(dur))
      } else {
        const el = makeNote(
          item.pitches.map((m) => midiToPitch(m)),
          dur,
        )
        const isLast = idx === pieces.length - 1
        measures[pc.mi].voices[0].push(
          isLast ? el : ({ ...el, tieStart: true } as NoteElement),
        )
      }
    })
    pos += item.dur
  }
  if (measures.length === 0) measures.push({ id: rid(), voices: [[]] })
  return measures
}

export function importMIDI(bytes: Uint8Array): Score {
  if (bytes.length < 14 || str4(bytes, 0) !== 'MThd')
    throw new Error('MIDIファイルとして読めませんでした')
  const format = read16(bytes, 8)
  const ntrks = read16(bytes, 10)
  let division = read16(bytes, 12)
  if (division <= 0 || division >= 0x8000) division = 480 // SMPTE/odd → fallback

  let p = 14
  const global: GlobalMeta = {}
  const tracks: ParsedTrack[] = []
  for (let t = 0; t < ntrks && p + 8 <= bytes.length; t++) {
    if (str4(bytes, p) !== 'MTrk') break
    const len = read32(bytes, p + 4)
    p += 8
    tracks.push(parseTrack(bytes, p, len, global))
    p += len
  }

  const tempo = global.tempoBpm ?? 120
  const time = global.time ?? { beats: 4, beatType: 4 }
  const keyFifths = global.fifths ?? 0

  // Instrument groups: format 0 → split by channel; else one per track.
  let groups: ParsedTrack[]
  if (format === 0) {
    const byCh = new Map<number, ParsedTrack>()
    for (const tr of tracks)
      for (const n of tr.notes) {
        let g = byCh.get(n.channel)
        if (!g) {
          g = { notes: [] }
          byCh.set(n.channel, g)
        }
        g.notes.push(n)
      }
    groups = [...byCh.values()]
  } else {
    groups = tracks.filter((tr) => tr.notes.length > 0)
  }
  if (groups.length === 0)
    throw new Error('音符が見つかりませんでした（対応していない形式かもしれません）')

  const gridTicks = Math.max(1, division / 16) // a 64th note
  const measureUnits = Math.max(
    1,
    Math.round((time.beats / time.beatType) * 64),
  )

  const parts: Part[] = []
  let maxMeasures = 1
  groups.forEach((g, gi) => {
    const measures = notesToMeasures(g.notes, gridTicks, measureUnits)
    maxMeasures = Math.max(maxMeasures, measures.length)
    parts.push({
      id: rid(),
      name: (g.name || `Part ${gi + 1}`).slice(0, 8),
      fullName: g.name,
      clef: guessClef(g.notes),
      transpose: 0,
      measures,
    })
  })
  // Pad every part to the same measure count.
  for (const part of parts)
    while (part.measures.length < maxMeasures)
      part.measures.push({ id: rid(), voices: [[]] })

  return {
    title: 'Imported',
    fileName: 'imported',
    parts,
    keyFifths,
    time,
    tempo,
  }
}
