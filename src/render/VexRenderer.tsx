import { useEffect, useRef, useState } from 'react'
import {
  Accidental,
  Beam,
  Curve,
  Formatter,
  Renderer,
  Stave,
  StaveNote,
  StaveTie,
  Stem,
  Tuplet,
  Voice,
} from 'vexflow'
import { getActiveFont } from './fonts'
import { tempoTimeline } from '../model/score'
import type {
  Clef,
  Measure,
  NoteElement,
  Score,
  TimeSignature,
} from '../types/score'
import type { Cursor } from '../types/editor'
import { makeRest } from '../model/score'
import {
  durationToWholeFraction,
  measureCapacityWhole,
  overflowGlyphs,
} from '../model/duration'
import type { NoteValue } from '../types/score'
import { buildStaveNote, type NoteStyle } from './vexMap'

// Logical layout constants (pre-zoom). Zoom is applied via context.scale().
// Part names sit *above* the staff, so the staff itself needs only a small
// left gutter (the staff starts further left = more room for measures).
const LABEL_W = 8
const LEFT_PAD = 6
const TOP_PAD = 10
const STAVE_H = 86 // vertical advance per part inside a system
const SYSTEM_GAP = 24
const MEASURE_W = 140
const FIRST_EXTRA = 64
const RIGHT_MARGIN = 14

const COLOR_NORMAL = '#16181d'
const COLOR_DARK_FG = '#e8eaee'
const COLOR_PREVIEW = 'rgba(29,111,224,0.48)'
const COLOR_OVERFLOW = '#e23b3b'
const HILITE = 'rgba(29,111,224,0.10)'
const HILITE_ERASE = 'rgba(226,59,59,0.12)'
const HILITE_PLAY = 'rgba(34,180,90,0.18)'

const NOTE_STYLE_PREVIEW: NoteStyle = {
  fillStyle: COLOR_PREVIEW,
  strokeStyle: COLOR_PREVIEW,
}
const NOTE_STYLE_OVERFLOW: NoteStyle = {
  fillStyle: COLOR_OVERFLOW,
  strokeStyle: COLOR_OVERFLOW,
}
const COLOR_SELECT = '#8a3ffc'
const NOTE_STYLE_SELECT: NoteStyle = {
  fillStyle: COLOR_SELECT,
  strokeStyle: COLOR_SELECT,
}
// Per-voice colours so 1st/2nd/3rd/4th voices are distinguishable.
const VOICE_COLOR = ['#16181d', '#1f6feb', '#1f9d57', '#c2255c']
const VOICE_COLOR_DIM = [
  'rgba(22,24,29,0.32)',
  'rgba(31,111,235,0.38)',
  'rgba(31,157,87,0.42)',
  'rgba(194,37,92,0.42)',
]
const CARET_COLOR = '#e8590c' // insertion-point vertical line

const KEY_NAMES = [
  'Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F',
  'C',
  'G', 'D', 'A', 'E', 'B', 'F#', 'C#',
]
function keyName(fifths: number): string {
  return KEY_NAMES[fifths + 7] ?? 'C'
}

export interface HitBox {
  x: number
  y: number
  w: number
  h: number
  partIndex: number
  measureIndex: number
  /** When set, this box targets a specific note/rest within a voice. */
  voiceIndex?: number
  elementIndex?: number
  checkbox?: boolean
  partLabel?: boolean
}

export interface ClickTarget {
  voiceIndex: number
  elementIndex: number
}

export interface VexRendererProps {
  score: Score
  /** Vertical/uniform scale (glyph size). */
  zoomY: number
  /** Horizontal spread (note spacing); glyphs unaffected. */
  zoomX: number
  /** 'wrap' = systems wrap to width; 'scroll' = all measures in one row. */
  layoutMode?: 'wrap' | 'scroll'
  /** Dark theme: draw staff/notes/text in a light foreground. */
  dark?: boolean
  containerWidth: number
  cursor: Cursor
  preview?: NoteElement | null
  previewOverflow?: boolean
  onCellClick?: (
    partIndex: number,
    measureIndex: number,
    target?: ClickTarget,
  ) => void
  onPartClick?: (partIndex: number) => void
  /** When true, mouse/touch drag draws a marquee that selects notes. */
  selectMode?: boolean
  /** Called on marquee release with every note hit inside the rectangle. */
  onSelectRect?: (
    hits: {
      partIndex: number
      measureIndex: number
      voiceIndex: number
      elementIndex: number
    }[],
  ) => void
  /** Highlights the cursor cell in red to signal "tap a note to erase". */
  eraser?: boolean
  /** Selected element range (highlighted), or null. */
  selectedIds?: ReadonlySet<string>
  selMethod?: 'range' | 'check'
  onSetSelection?: (target: ClickTarget & { partIndex: number; measureIndex: number }, selected: boolean) => void
  anchorId?: string | null
  /** Measure index currently being played (highlighted green), or null. */
  playMeasure?: number | null
  /** Only used as a redraw trigger when the active music font changes. */
  fontToken?: string
  bandAlpha?: number
  hiddenParts?: Record<string, boolean>
  overflowWhole?: number
  swipeEdit?: boolean
  onSwipePitch?: (t: ClickTarget & { partIndex:number; measureIndex:number }, steps:number) => void
  onSwipeDuration?: (t: ClickTarget & { partIndex:number; measureIndex:number }, steps:number) => void
  onNoteTap?: (t: ClickTarget & { partIndex:number; measureIndex:number }) => void
  onSwipeEnd?: () => void
}

export function VexRenderer({
  score,
  zoomY,
  zoomX,
  layoutMode,
  dark,
  containerWidth,
  cursor,
  preview,
  previewOverflow,
  onCellClick,
  onPartClick,
  selectMode,
  onSelectRect,
  eraser,
  selectedIds,
  selMethod,
  onSetSelection,
  anchorId,
  playMeasure,
  fontToken,
  bandAlpha = 0.05,
  hiddenParts,
  overflowWhole = 0,
  swipeEdit = false,
  onSwipePitch,
  onSwipeDuration,
  onNoteTap,
  onSwipeEnd,
}: VexRendererProps) {
  const [swipeHi, setSwipeHi] = useState<{ partIndex: number; measureIndex: number; voiceIndex: number; elementIndex: number } | null>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const marqueeRef = useRef<HTMLDivElement>(null)
  const marquee = useRef<{ x0: number; y0: number; moved: number } | null>(null)
  const draggedRef = useRef(false)
  const gestureRef = useRef<{target: ClickTarget & {partIndex:number;measureIndex:number};x0:number;y0:number;axis:'v'|'h'|null;appliedPitch:number;appliedDur:number}|null>(null)
  const checkPaintRef = useRef<{ pointerId: number; value: boolean; touched: Set<string> } | null>(null)
  const hitboxRef = useRef<HitBox[]>([])
  // Logical (pre-zoom) bounds of the cursor's measure cell, captured each draw
  // so we can scroll it into view when the cursor moves.
  const cursorRectRef = useRef<{
    x: number
    y: number
    w: number
    h: number
  } | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    host.innerHTML = ''
    hitboxRef.current = []
    cursorRectRef.current = null

    const partEntries = score.parts.map((part, origIndex) => ({ part, origIndex }))
      .filter(({ part }) => !hiddenParts?.[part.id])
    const parts = partEntries.map(({ part }) => part)
    if (parts.length === 0) return

    // zoomY uniformly scales glyphs + layout via ctx.scale (no distortion).
    // zoomX adds extra horizontal note spacing on top (hstretch).
    const hstretch = zoomX
    const logicalW = Math.max(320, containerWidth / zoomY)
    const usableW = logicalW - LABEL_W - LEFT_PAD - RIGHT_MARGIN
    const mw = MEASURE_W * hstretch // desired note-area width per measure
    const firstExtra = FIRST_EXTRA + Math.abs(score.keyFifths) * 11
    const totalMeasures = Math.max(...parts.map((p) => p.measures.length))

    // Per-part running clef/key/time + "changed here" flags, so mid-piece
    // clef/key/time changes are drawn (and persist) from their measure on.
    const effClef: Clef[][] = []
    const clefChange: boolean[][] = []
    const effKey: number[][] = []
    const keyChange: boolean[][] = []
    const effTime: TimeSignature[][] = []
    const timeChange: boolean[][] = []
    for (let pi = 0; pi < parts.length; pi++) {
      const p = parts[pi]
      let curClef: Clef = p.clef
      let curKey = score.keyFifths
      let curTime = score.time
      const ec: Clef[] = []
      const cc: boolean[] = []
      const ek: number[] = []
      const kc: boolean[] = []
      const et: TimeSignature[] = []
      const tc: boolean[] = []
      for (let mi = 0; mi < totalMeasures; mi++) {
        const m = p.measures[mi]
        let clefChg = false
        let keyChg = false
        let timeChg = false
        if (m?.clef && m.clef !== curClef) {
          curClef = m.clef
          clefChg = true
        }
        if (m && m.keyFifths !== undefined && m.keyFifths !== curKey) {
          curKey = m.keyFifths
          keyChg = true
        }
        if (
          m?.time &&
          (m.time.beats !== curTime.beats || m.time.beatType !== curTime.beatType)
        ) {
          curTime = m.time
          timeChg = true
        }
        ec.push(curClef)
        cc.push(clefChg)
        ek.push(curKey)
        kc.push(keyChg)
        et.push(curTime)
        tc.push(timeChg)
      }
      effClef.push(ec)
      clefChange.push(cc)
      effKey.push(ek)
      keyChange.push(kc)
      effTime.push(et)
      timeChange.push(tc)
    }


    // Each measure's note-area width includes actual voice contents and inline changes.
    const colNoteW: number[] = []
    for (let mi = 0; mi < totalMeasures; mi++) {
      let contentW = 0
      let changeOverhead = 0
      for (let pi = 0; pi < parts.length; pi++) {
        const m = parts[pi].measures[mi]
        if (m) for (const voice of m.voices) {
          const voiceWidth = voice.reduce((sum, element) => sum +
            (element.kind === 'rest' ? 16 : 20) +
            (element.kind === 'note' && element.pitches.some((pitch) => pitch.alter !== 0) ? 12 : 0) +
            element.duration.dots * 6 + (element.duration.tuplet ? 5 : 0), 0)
          contentW = Math.max(contentW, voiceWidth)
        }
        changeOverhead = Math.max(changeOverhead,
          (clefChange[pi][mi] ? 30 : 0) +
          (keyChange[pi][mi] ? 8 + Math.abs(effKey[pi][mi]) * 10 : 0) +
          (timeChange[pi][mi] ? 26 : 0))
      }
      const minNeeded = 24 + contentW + changeOverhead + (cursor.measureIndex === mi ? 24 : 0)
      colNoteW.push(Math.max(mw, minNeeded))
    }

    // Pack measures into systems. 'scroll' = one long row (horizontal scroll);
    // 'wrap' = wrap to the width by accumulated measure widths.
    const systems: number[][] = []
    if (layoutMode === 'scroll') {
      const all: number[] = []
      for (let mi = 0; mi < totalMeasures; mi++) all.push(mi)
      systems.push(all)
    } else {
      let row: number[] = []
      let rowW = 0
      for (let mi = 0; mi < totalMeasures; mi++) {
        const first = row.length === 0
        const wCol = colNoteW[mi] + (first ? firstExtra : 0)
        if (!first && rowW + wCol > usableW) {
          systems.push(row)
          row = [mi]
          rowW = colNoteW[mi] + firstExtra
        } else {
          row.push(mi)
          rowW += wCol
        }
      }
      if (row.length) systems.push(row)
      if (systems.length === 0) systems.push([])
    }
    const systemCount = systems.length

    const rowWidths: number[][] = systems.map((row, si) => {
      const widths = row.map((mi, idx) => colNoteW[mi] + (idx === 0 ? firstExtra : 0))
      if (layoutMode !== 'scroll' && si < systems.length - 1 && widths.length > 0) {
        const spare = usableW - widths.reduce((sum, width) => sum + width, 0)
        if (spare > 0) {
          const each = spare / widths.length
          for (let i = 0; i < widths.length; i++) widths[i] += each
        }
      }
      return widths
    })

    let logicalContentW = logicalW
    for (const widths of rowWidths) {
      let w = LABEL_W + LEFT_PAD + RIGHT_MARGIN
      for (const width of widths) w += width
      if (w > logicalContentW) logicalContentW = w
    }

    const systemHeight = parts.length * STAVE_H + SYSTEM_GAP
    const logicalH = TOP_PAD + systemCount * systemHeight

    // Effective tempo per measure (global); drawn where it changes.
    const effTempo = tempoTimeline(score)

    const renderer = new Renderer(host, Renderer.Backends.SVG)
    renderer.resize(logicalContentW * zoomY, logicalH * zoomY)
    const ctx = renderer.getContext()
    ctx.scale(zoomY, zoomY)
    // Foreground colour (staff lines, clefs, rests, text) — light in dark mode.
    const fg = dark ? COLOR_DARK_FG : COLOR_NORMAL
    ctx.setFillStyle(fg)
    ctx.setStrokeStyle(fg)

    for (let s = 0; s < systemCount; s++) {
      const systemTop = TOP_PAD + s * systemHeight
      const row = systems[s]
      const widths = rowWidths[s]

      const probe = new Stave(0, 0, 10)
      const lineTopOff = probe.getYForLine(0)
      const lineBotOff = probe.getYForLine(4)
      const bandY = systemTop + lineTopOff
      const bandH = (parts.length - 1) * STAVE_H + lineBotOff - lineTopOff
      const alpha = Math.min(0.14, Math.max(0, bandAlpha) * (dark ? 1.2 : 1))
      ctx.save()
      ctx.setFillStyle(dark ? `rgba(232,234,238,${alpha})` : `rgba(22,24,29,${alpha})`)
      ctx.fillRect(
        LABEL_W + LEFT_PAD - 5,
        bandY,
        widths.reduce((sum, width) => sum + width, 0) + 11,
        bandH,
      )
      const barAlpha = Math.min(0.5, Math.max(0, bandAlpha) * 6)
      ctx.setFillStyle(dark ? `rgba(232,234,238,${barAlpha})` : `rgba(22,24,29,${barAlpha})`)
      ctx.fillRect(
        LABEL_W + LEFT_PAD - 5,
        bandY,
        3,
        bandH,
      )
      ctx.restore()

      let x = LABEL_W + LEFT_PAD
      for (let col = 0; col < row.length; col++) {
        const measureIndex = row[col]
        const isFirst = col === 0
        const w = widths[col]

        for (let pi = 0; pi < parts.length; pi++) {
          const origIndex = partEntries[pi].origIndex
          const part = parts[pi]
          const measure = part.measures[measureIndex]
          const y = systemTop + pi * STAVE_H

          // Playhead: highlight the measure currently sounding.
          if (playMeasure === measureIndex) {
            ctx.save()
            ctx.setFillStyle(HILITE_PLAY)
            ctx.fillRect(x, y, w, STAVE_H)
            ctx.restore()
          }

          // Cursor cell highlight (red when erasing).
          if (
            cursor.partIndex === origIndex &&
            cursor.measureIndex === measureIndex
          ) {
            ctx.save()
            ctx.setFillStyle(eraser ? HILITE_ERASE : HILITE)
            ctx.fillRect(x, y, w, STAVE_H)
            ctx.restore()
            cursorRectRef.current = { x, y, w, h: STAVE_H }
          }

          const eClef = effClef[pi][measureIndex]
          const eKey = effKey[pi][measureIndex]
          const eTime = effTime[pi][measureIndex]

          const stave = new Stave(x, y, w)
          if (isFirst || clefChange[pi][measureIndex]) stave.addClef(eClef)
          if (isFirst || keyChange[pi][measureIndex]) {
            stave.addKeySignature(keyName(eKey))
          }
          if (isFirst || timeChange[pi][measureIndex]) {
            stave.addTimeSignature(`${eTime.beats}/${eTime.beatType}`)
          }
          stave.setContext(ctx).draw()

          if (isFirst) {
            ctx.save()
            ctx.setFont('Arial', 12, 'bold')
            ctx.setFillStyle(fg)
            ctx.fillText(part.name, LEFT_PAD, y + 26)
            const partLabelWidth = Math.max(48, ctx.measureText(part.name).width + 8)
            ctx.restore()
            hitboxRef.current.push({ x: LEFT_PAD - 4, y: y + 8, w: partLabelWidth, h: 24, partIndex: origIndex, measureIndex, partLabel: true })
          }

          // Tempo marking above the top staff where the tempo changes.
          if (
            pi === 0 &&
            (measureIndex === 0 ||
              effTempo[measureIndex] !== effTempo[measureIndex - 1])
          ) {
            ctx.save()
            ctx.setFont('Arial', 12, 'bold')
            ctx.setFillStyle(fg)
            ctx.fillText(
              `♩=${Math.round(effTempo[measureIndex])}`,
              stave.getNoteStartX() - 8,
              Math.max(y + 9, stave.getYForLine(0) - 6),
            )
            ctx.restore()
          }

          const elementHits = drawMeasure({
            ctx,
            stave,
            clef: eClef,
            measure,
            measureIndex,
            partIndex: origIndex,
            time: eTime,
            cursor,
            preview: preview ?? null,
            previewOverflow: !!previewOverflow,
            selection: null,
            selectedIds,
            selMethod,
            anchorId,
            fg,
            keyName: keyName(eKey),
            guide: true,
            highlight: swipeHi?.partIndex === origIndex && swipeHi.measureIndex === measureIndex ? { voiceIndex: swipeHi.voiceIndex, elementIndex: swipeHi.elementIndex } : null,
          })

          if (origIndex === cursor.partIndex && measureIndex === cursor.measureIndex && overflowWhole > 0) {
            const text = 'オーバー長：' + overflowGlyphs(overflowWhole).join('')
            ctx.save(); ctx.setFont('sans-serif', 12, 'bold'); ctx.setFillStyle('#e23b3b');
            ctx.fillText(text, stave.getX() + stave.getWidth() - ctx.measureText(text).width - 2, stave.getYForLine(0) - 6); ctx.restore()
          }

          if (pi === 0 && score.marks?.[measureIndex]) {
            drawMarkBox(ctx, x + (isFirst ? 42 : 0), systemTop + lineTopOff - 6, score.marks[measureIndex], fg, !!dark)
          }
          if (isFirst && pi === 0) {
            drawMeasureNumber(ctx, x, systemTop + lineTopOff - 2, measureIndex + 1, fg)
          }

          // Cell-level hitbox (fallback / append target).
          hitboxRef.current.push({
            x,
            y,
            w,
            h: STAVE_H,
            partIndex: origIndex,
            measureIndex,
          })
          // Per-note hitboxes (checked first → tap a note to select/erase it).
          for (const h of elementHits) {
            hitboxRef.current.push({
              x: h.x,
              y,
              w: h.w,
              h: STAVE_H,
            partIndex: origIndex,
              measureIndex,
              voiceIndex: h.voiceIndex,
              elementIndex: h.elementIndex,
            })
            if (selMethod === 'check' && h.checkX !== undefined && h.checkY !== undefined) hitboxRef.current.push({
              x: h.checkX, y: h.checkY, w: 10, h: 10, partIndex: origIndex,
              measureIndex, voiceIndex: h.voiceIndex, elementIndex: h.elementIndex, checkbox: true,
            })
          }
        }
        x += w
      }
    }
  }, [
    score,
    zoomY,
    zoomX,
    layoutMode,
    dark,
    containerWidth,
    cursor,
    preview,
    previewOverflow,
    eraser,
    selectedIds,
    anchorId,
    playMeasure,
    fontToken,
    selMethod,
    bandAlpha,
    hiddenParts,
    swipeHi,
    overflowWhole,
  ])

  // Scroll the cursor's measure into view when the cursor moves (input,
  // auto-advance, nav bar, tap). Keyed only on the cursor so it never fights
  // the user's own panning/zooming, and only nudges when actually off-screen.
  useEffect(() => {
    const host = hostRef.current
    const rect = cursorRectRef.current
    if (!host || !rect) return
    const scroller = host.closest('.staff-scroll') as HTMLElement | null
    if (!scroller) return
    const hostBox = host.getBoundingClientRect()
    const scBox = scroller.getBoundingClientRect()
    const top = hostBox.top - scBox.top + scroller.scrollTop + rect.y * zoomY
    const left = hostBox.left - scBox.left + scroller.scrollLeft + rect.x * zoomY
    const h = rect.h * zoomY
    const w = rect.w * zoomY
    const pad = 20
    const viewH = scroller.clientHeight
    const viewW = scroller.clientWidth
    if (top < scroller.scrollTop + pad) {
      scroller.scrollTop = Math.max(0, top - pad)
    } else if (top + h > scroller.scrollTop + viewH - pad) {
      scroller.scrollTop = top + h - viewH + pad
    }
    if (left < scroller.scrollLeft + pad) {
      scroller.scrollLeft = Math.max(0, left - pad)
    } else if (left + w > scroller.scrollLeft + viewW - pad) {
      scroller.scrollLeft = left + w - viewW + pad
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cursor.partIndex,
    cursor.measureIndex,
    cursor.voiceIndex,
    cursor.elementIndex,
  ])

  function handleClick(e: React.MouseEvent<HTMLDivElement>) {
    // Ignore the click that ends a marquee drag.
    if (draggedRef.current) {
      draggedRef.current = false
      return
    }
    if (!onCellClick) return
    const svg = hostRef.current?.querySelector('svg')
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const lx = (e.clientX - rect.left) / zoomY
    const ly = (e.clientY - rect.top) / zoomY
    const inside = (b: HitBox) =>
      lx >= b.x && lx <= b.x + b.w && ly >= b.y && ly <= b.y + b.h
    const labelHit = hitboxRef.current.find((b) => b.partLabel && inside(b))
    if (labelHit) { onPartClick?.(labelHit.partIndex); return }
    // Prefer a specific note (small band) over the whole-measure cell box.
    // When voices overlap at the same x, prefer the one in the active voice.
    const noteHits = hitboxRef.current.filter(
      (b) => b.elementIndex !== undefined && inside(b),
    )
    const nearest = (items: HitBox[]) => items.reduce<HitBox | undefined>((best, b) => {
      const distance = Math.abs(lx - (b.x + b.w / 2))
      return !best || distance < Math.abs(lx - (best.x + best.w / 2)) ? b : best
    }, undefined)
    const noteHit = nearest(noteHits.filter((b) => b.voiceIndex === cursor.voiceIndex)) ?? nearest(noteHits)
    if (noteHit) {
      onCellClick(noteHit.partIndex, noteHit.measureIndex, {
        voiceIndex: noteHit.voiceIndex ?? 0,
        elementIndex: noteHit.elementIndex ?? 0,
      })
      return
    }
    const cellHit = hitboxRef.current.find(
      (b) => b.elementIndex === undefined && inside(b),
    )
    if (cellHit) onCellClick(cellHit.partIndex, cellHit.measureIndex)
  }

  // ── Marquee (drag-rectangle) selection, active only in select mode ─────────
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    draggedRef.current = false // fresh interaction; clear any stale drag flag
    if ((e.pointerType === 'mouse' && e.button !== 0)) return
    const wrap = wrapRef.current
    if (!wrap) return
    if (!selectMode && swipeEdit && e.isPrimary) {
      const svg=hostRef.current?.querySelector('svg'); if(!svg)return
      const rect=svg.getBoundingClientRect(), lx=(e.clientX-rect.left)/zoomY, ly=(e.clientY-rect.top)/zoomY
      const inside=(b:HitBox)=>lx>=b.x&&lx<=b.x+b.w&&ly>=b.y&&ly<=b.y+b.h
      const hits=hitboxRef.current.filter(b=>b.elementIndex!==undefined&&inside(b))
      const b=hits.find(x=>x.voiceIndex===cursor.voiceIndex)??hits[0]
      if(!b)return
      gestureRef.current={target:{partIndex:b.partIndex,measureIndex:b.measureIndex,voiceIndex:b.voiceIndex??0,elementIndex:b.elementIndex??0},x0:e.clientX,y0:e.clientY,axis:null,appliedPitch:0,appliedDur:0}
      e.stopPropagation(); try{wrap.setPointerCapture(e.pointerId)}catch{}; return
    }
    if (selectMode && selMethod === 'check' && e.isPrimary) {
      const svg=hostRef.current?.querySelector('svg'); if(!svg)return
      const rect=svg.getBoundingClientRect(), lx=(e.clientX-rect.left)/zoomY, ly=(e.clientY-rect.top)/zoomY
      const box=hitboxRef.current.find(b=>b.checkbox&&lx>=b.x&&lx<=b.x+b.w&&ly>=b.y&&ly<=b.y+b.h)
      if(box){
        const target={partIndex:box.partIndex,measureIndex:box.measureIndex,voiceIndex:box.voiceIndex??0,elementIndex:box.elementIndex??0}
        const id=score.parts[target.partIndex]?.measures[target.measureIndex]?.voices[target.voiceIndex]?.[target.elementIndex]?.id
        const value=id ? !selectedIds?.has(id) : true
        checkPaintRef.current={pointerId:e.pointerId,value,touched:new Set()}
        const key=`${target.partIndex}:${target.measureIndex}:${target.voiceIndex}:${target.elementIndex}`
        checkPaintRef.current.touched.add(key); onSetSelection?.(target,value); draggedRef.current=true; e.stopPropagation()
      }
      return
    }
    if (selectMode) return // tap based range selection; preserve native scrolling
  }
  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const paint=checkPaintRef.current
    if(paint && paint.pointerId===e.pointerId){
      const svg=hostRef.current?.querySelector('svg'); if(!svg)return
      const rect=svg.getBoundingClientRect(), lx=(e.clientX-rect.left)/zoomY, ly=(e.clientY-rect.top)/zoomY
      const box=hitboxRef.current.find(b=>b.checkbox&&lx>=b.x&&lx<=b.x+b.w&&ly>=b.y&&ly<=b.y+b.h)
      if(box){const key=`${box.partIndex}:${box.measureIndex}:${box.voiceIndex??0}:${box.elementIndex??0}`;if(!paint.touched.has(key)){paint.touched.add(key);onSetSelection?.({partIndex:box.partIndex,measureIndex:box.measureIndex,voiceIndex:box.voiceIndex??0,elementIndex:box.elementIndex??0},paint.value)}}
      return
    }
    const g=gestureRef.current
    if(g){const dx=e.clientX-g.x0,dy=e.clientY-g.y0;if(!g.axis&&Math.max(Math.abs(dx),Math.abs(dy))>=14){g.axis=Math.abs(dy)>=Math.abs(dx)?'v':'h';setSwipeHi({...g.target})}if(g.axis==='v'){const total=Math.trunc(-dy/18),delta=total-g.appliedPitch;if(delta){onSwipePitch?.(g.target,delta);g.appliedPitch=total}}else if(g.axis==='h'){const total=Math.trunc(dx/24),delta=total-g.appliedDur;if(delta){onSwipeDuration?.(g.target,delta);g.appliedDur=total}}return}
    const mq = marquee.current
    const wrap = wrapRef.current
    if (!mq || !wrap) return
    const r = wrap.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    mq.moved = Math.max(mq.moved, Math.abs(x - mq.x0) + Math.abs(y - mq.y0))
    const m = marqueeRef.current
    if (m) {
      m.style.left = `${Math.min(x, mq.x0)}px`
      m.style.top = `${Math.min(y, mq.y0)}px`
      m.style.width = `${Math.abs(x - mq.x0)}px`
      m.style.height = `${Math.abs(y - mq.y0)}px`
    }
  }
  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if(checkPaintRef.current?.pointerId===e.pointerId){checkPaintRef.current=null;return}
    const g=gestureRef.current
    if(g){if(!g.axis)onNoteTap?.(g.target);setSwipeHi(null);onSwipeEnd?.();draggedRef.current=true;gestureRef.current=null;return}
    const mq = marquee.current
    if (!mq) return
    marquee.current = null
    const m = marqueeRef.current
    if (m) m.style.display = 'none'
    if (mq.moved < 5) return // treat as a tap → let onClick handle it
    draggedRef.current = true // suppress the trailing click

    const svg = hostRef.current?.querySelector('svg')
    const wrap = wrapRef.current
    if (!svg || !wrap || !onSelectRect) return
    const sr = svg.getBoundingClientRect()
    const toLogX = (cx: number) => (cx - sr.left) / zoomY
    const toLogY = (cy: number) => (cy - sr.top) / zoomY
    const wr = wrap.getBoundingClientRect()
    const lx1 = toLogX(wr.left + mq.x0)
    const ly1 = toLogY(wr.top + mq.y0)
    const lx2 = toLogX(e.clientX)
    const ly2 = toLogY(e.clientY)
    const minX = Math.min(lx1, lx2)
    const maxX = Math.max(lx1, lx2)
    const minY = Math.min(ly1, ly2)
    const maxY = Math.max(ly1, ly2)
    const hits = hitboxRef.current
      .filter(
        (b) =>
          b.elementIndex !== undefined &&
          b.x < maxX &&
          b.x + b.w > minX &&
          b.y < maxY &&
          b.y + b.h > minY,
      )
      .map((b) => ({
        partIndex: b.partIndex,
        measureIndex: b.measureIndex,
        voiceIndex: b.voiceIndex ?? 0,
        elementIndex: b.elementIndex ?? 0,
      }))
    onSelectRect(hits)
  }

  return (
    <div
      ref={wrapRef}
      className="vex-wrap"
      style={swipeEdit ? { touchAction: 'none' } : selectMode && selMethod === 'check' ? { touchAction: 'pan-y' } : undefined}
      onClick={handleClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div ref={hostRef} className="vex-host" />
      <div ref={marqueeRef} className="marquee" style={{ display: 'none' }} />
    </div>
  )
}

export interface DrawMeasureArgs {
  ctx: ReturnType<Renderer['getContext']>
  stave: Stave
  clef: Clef
  measure: Measure | undefined
  measureIndex: number
  partIndex: number
  time: TimeSignature
  cursor: Cursor
  preview: NoteElement | null
  previewOverflow: boolean
  selection: null
  selectedIds?: ReadonlySet<string>
  selMethod?: 'range' | 'check'
  anchorId?: string | null
  /** Foreground colour (light in dark mode) for voice 0 + plain glyphs. */
  fg: string
  /** Effective key signature name (e.g. 'G', 'Bb') for accidental calc. */
  keyName: string
  /** Show faint "remaining beats" ghost rests (on-screen editing). Off for
   *  print/PDF, which keeps the classic whole-rest for empty measures. */
  guide?: boolean
  highlight?: { voiceIndex: number; elementIndex: number } | null
}

type DrawContext = ReturnType<Renderer['getContext']>

export function drawMarkBox(ctx: DrawContext, x: number, bottomY: number, text: string, fg: string, dark: boolean): void {
  ctx.save()
  ctx.setFont('sans-serif', 11, 'bold')
  const width = ctx.measureText(text).width + 8
  ctx.setFillStyle(dark ? '#1c1f26' : '#ffffff')
  ctx.fillRect(x, bottomY - 15, width, 15)
  ctx.setStrokeStyle(fg)
  ctx.setLineWidth(1)
  ctx.beginPath()
  ctx.moveTo(x, bottomY - 15); ctx.lineTo(x + width, bottomY - 15)
  ctx.lineTo(x + width, bottomY); ctx.lineTo(x, bottomY)
  ctx.lineTo(x, bottomY - 15); ctx.stroke()
  ctx.setFillStyle(fg)
  ctx.fillText(text, x + 4, bottomY - 3)
  ctx.restore()
}

export function drawMeasureNumber(ctx: DrawContext, x: number, y: number, n: number, fg: string): void {
  ctx.save()
  ctx.setFont('sans-serif', 10)
  ctx.setFillStyle(fg)
  ctx.fillText(String(n), x, y)
  ctx.restore()
}

interface ElementHit {
  voiceIndex: number
  elementIndex: number
  x: number
  w: number
  checkX?: number
  checkY?: number
}

// Build the tuplet groups for one voice's notes (mutates notes' tick scaling).
function buildVoiceTuplets(
  elements: NoteElement[],
  notes: StaveNote[],
): Tuplet[] {
  const tuplets: Tuplet[] = []
  const n = elements.length
  let i = 0
  while (i < n) {
    const tup = elements[i].duration.tuplet
    if (tup && notes[i]) {
      let j = i + 1
      while (
        j < n &&
        notes[j] &&
        elements[j].duration.tuplet?.actual === tup.actual &&
        elements[j].duration.tuplet?.normal === tup.normal
      ) {
        j++
      }
      // Split the run into groups of `actual` notes so consecutive triplets
      // become separate ┌3┐ brackets (not one big ┌3┐ over 6/9 notes).
      for (let k = i; k < j; k += tup.actual) {
        const end = Math.min(k + tup.actual, j)
        try {
          tuplets.push(
            new Tuplet(notes.slice(k, end), {
              numNotes: tup.actual,
              notesOccupied: tup.normal,
            }),
          )
        } catch {
          /* ignore a malformed tuplet group */
        }
      }
      i = j
    } else {
      i++
    }
  }
  return tuplets
}

// Decompose a leftover duration (whole-note fraction) into rest note-values,
// using rests no larger than one beat so the guide reads as "remaining beats".
// The odd "makeup" rest is placed on the LEFT (next to the notes), i.e. values
// run smallest→largest (e.g. 16th, 8th, ♩, ♩), so a partial beat is completed
// right after the notes before the whole-beat rests.
function ghostRestValues(remaining: number, beatType: number): NoteValue[] {
  const VALUES: NoteValue[] = [1, 2, 4, 8, 16, 32, 64]
  const usable = VALUES.filter((v) => v >= beatType) // each rest ≤ one beat
  const out: NoteValue[] = []
  let rem = remaining
  for (const v of usable) {
    while (rem >= 1 / v - 1e-6 && out.length < 64) {
      out.push(v)
      rem -= 1 / v
    }
  }
  return out.reverse() // smallest first → makeup rest sits next to the notes
}

export function drawMeasure(args: DrawMeasureArgs): ElementHit[] {
  const {
    ctx,
    stave,
    clef,
    measure,
    measureIndex,
    partIndex,
    time,
    cursor,
    preview,
    previewOverflow,
    selectedIds,
    anchorId,
    fg,
    keyName: keySigName,
    guide = false,
    highlight = null,
  } = args

  if (measure?.repeat !== undefined) {
    // Use the music font's dedicated repeat glyphs (SMuFL repeat1Bar
    // U+E500 / repeat2Bars U+E501 in Bravura/Leland/Petaluma), not a text '%'.
    ctx.save()
    ctx.setFillStyle(fg)
    ctx.setFont(getActiveFont(), 40, '')
    const ch = measure.repeat === 1 ? '' : ''
    const w = ctx.measureText(ch).width
    const cx = stave.getX() + stave.getWidth() / 2
    ctx.fillText(ch, cx - w / 2, stave.getYForLine(2) + 14)
    ctx.restore()
    if (cursor.partIndex === partIndex && cursor.measureIndex === measureIndex) {
      ctx.save()
      ctx.setStrokeStyle(CARET_COLOR)
      ctx.setLineWidth(2)
      const x = stave.getNoteStartX()
      ctx.beginPath(); ctx.moveTo(x, stave.getYForLine(0) - 8); ctx.lineTo(x, stave.getYForLine(4) + 8); ctx.stroke()
      ctx.restore()
    }
    return []
  }

  const modelVoices: NoteElement[][] = measure ? measure.voices : [[]]
  const isCursorCell =
    cursor.partIndex === partIndex && cursor.measureIndex === measureIndex
  const showPreview = isCursorCell && preview != null
  const multi = modelVoices.length > 1
  const allEmpty = modelVoices.every((v) => v.length === 0)

  // Voice 0 uses the theme foreground; others get distinct hues.
  const voiceColors = [fg, VOICE_COLOR[1], VOICE_COLOR[2], VOICE_COLOR[3]]
  const fgDim = fg === COLOR_NORMAL ? VOICE_COLOR_DIM[0] : 'rgba(232,234,238,0.4)'
  const voiceDims = [fgDim, VOICE_COLOR_DIM[1], VOICE_COLOR_DIM[2], VOICE_COLOR_DIM[3]]
  // Faint colour for the "remaining beats" ghost rests.
  const ghostColor =
    fg === COLOR_NORMAL ? 'rgba(22,24,29,0.20)' : 'rgba(232,234,238,0.26)'

  const vexVoices: Voice[] = []
  const allTuplets: Tuplet[] = []
  const built: {
    voiceIndex: number
    notes: StaveNote[]
    realCount: number
    elements: NoteElement[]
    previewNote: StaveNote | null
  }[] = []

  const isCursorPart = partIndex === cursor.partIndex

  modelVoices.forEach((elements, vi) => {
    const showHere = showPreview && vi === cursor.voiceIndex

    const dimVoice = isCursorPart && multi && vi !== cursor.voiceIndex
    const vColor = dimVoice
      ? voiceDims[vi % voiceDims.length]
      : voiceColors[vi % voiceColors.length]
    const voiceStyle: NoteStyle = { fillStyle: vColor, strokeStyle: vColor }

    // Committed notes (parallel to `elements`) — used for tuplets/ties/slurs/hits.
    // Existing notes keep their normal colour even when the *next* note would
    // overflow; only the preview note itself goes red (clearer signal).
    const realNotes: StaveNote[] = elements.map((el, i) => {
      const isSel = selectedIds?.has(el.id) ?? false
      const isAnchor = anchorId === el.id
      const isSwipeHi = highlight != null && vi === highlight.voiceIndex && i === highlight.elementIndex
      const style = isAnchor
        ? { fillStyle: '#f59e0b', strokeStyle: '#b45309' }
        : isSwipeHi
          ? { fillStyle: '#2563eb', strokeStyle: '#2563eb' }
          : isSel ? NOTE_STYLE_SELECT : voiceStyle
      return buildStaveNote(el, clef, style)
    })

    // The preview is inserted at the cursor position so it appears where the
    // note will actually go (WYSIWYG), not always at the end.
    let previewNote: StaveNote | null = null
    let voiceNotes: StaveNote[] = realNotes
    if (showHere && preview) {
      const style = previewOverflow ? NOTE_STYLE_OVERFLOW : NOTE_STYLE_PREVIEW
      previewNote = buildStaveNote(preview, clef, style)
      const at = Math.max(0, Math.min(cursor.elementIndex, realNotes.length))
      voiceNotes = [...realNotes.slice(0, at), previewNote, ...realNotes.slice(at)]
    }

    // Skip empty voices, except voice 0 of a fully-empty measure. Avoids
    // clutter on unused voices.
    const isEmptyVoice = realNotes.length === 0 && !previewNote
    if (isEmptyVoice && !(vi === 0 && allEmpty)) return

    if (guide) {
      // Fill the unfilled remainder with faint "ghost" rests so notes sit at
      // their true beat positions (a lone ♩ in 4/4 stays at beat 1 instead of
      // stretching to half-bar) and the empty beats are visible. Display-only:
      // not in `realNotes`/`built`, so no hitboxes / tuplets / ties / model.
      const usedReal = elements.reduce(
        (s, el) => s + durationToWholeFraction(el.duration),
        0,
      )
      const previewAdd =
        showHere && preview ? durationToWholeFraction(preview.duration) : 0
      const remaining = measureCapacityWhole(time) - usedReal - previewAdd
      if (remaining > 1e-6) {
        const ghostStyle: NoteStyle = {
          fillStyle: ghostColor,
          strokeStyle: ghostColor,
        }
        const ghosts = ghostRestValues(remaining, time.beatType).map((v) =>
          buildStaveNote(makeRest({ value: v, dots: 0 }), clef, ghostStyle),
        )
        voiceNotes = [...voiceNotes, ...ghosts]
      }
    } else if (isEmptyVoice) {
      // Print/no-guide: classic single whole rest, centred in the measure.
      const wr = buildStaveNote(makeRest({ value: 1, dots: 0 }), clef)
      try {
        ;(wr as unknown as { setCenterAlignment: (b: boolean) => void }).setCenterAlignment(
          true,
        )
      } catch {
        /* older VexFlow: leave default position */
      }
      voiceNotes = [wr]
    }

    if (voiceNotes.length === 0) return

    if (multi) {
      const dir = vi === 0 ? Stem.UP : vi === 1 ? Stem.DOWN : null
      if (dir !== null) {
        for (const n of voiceNotes) {
          try {
            n.setStemDirection(dir)
          } catch {
            /* rests have no stem */
          }
        }
      }
    }

    const voice = new Voice({ numBeats: time.beats, beatValue: time.beatType })
    voice.setStrict(false)
    voice.addTickables(voiceNotes)
    vexVoices.push(voice)
    allTuplets.push(...buildVoiceTuplets(elements, realNotes))
    built.push({
      voiceIndex: vi,
      notes: realNotes,
      realCount: elements.length,
      elements,
      previewNote,
    })
  })

  if (vexVoices.length === 0) return []

  // Auto-compute displayed accidentals (sharps/flats + naturals to cancel prior
  // accidentals / the key signature) across all voices of the measure.
  try {
    Accidental.applyAccidentals(vexVoices, keySigName)
  } catch {
    /* ignore */
  }

  // Derive the note area from the stave's actual note-start (accounts for any
  // clef/key/time drawn on this measure, incl. mid-system changes).
  const areaStartX = stave.getNoteStartX()
  const endX = stave.getX() + stave.getWidth()
  const noteAreaWidth = Math.max(60, endX - areaStartX - 14)

  try {
    new Formatter().joinVoices(vexVoices).format(vexVoices, noteAreaWidth)
  } catch (err) {
    console.warn('[NamaComp] format failed for measure', measureIndex, err)
  }

  const beams: Beam[] = []
  for (const b of built) {
    try {
      beams.push(...Beam.generateBeams(b.notes))
    } catch {
      /* ignore */
    }
  }

  for (const voice of vexVoices) voice.draw(ctx, stave)
  for (const beam of beams) beam.setContext(ctx).draw()
  for (const t of allTuplets) t.setContext(ctx).draw()

  if (args.selMethod === 'check') {
    for (const b of built) for (let i = 0; i < b.realCount; i++) {
      const note = b.notes[i], el = measure?.voices[b.voiceIndex]?.[i]
      if (!note || !el) continue
      const x = note.getAbsoluteX() + 8, y = note.getYs()[0] - 5, size = 9
      ctx.save(); ctx.setFillStyle('#fff'); ctx.fillRect(x,y,size,size); ctx.setStrokeStyle('#4b5563'); ctx.setLineWidth(1); ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+size,y); ctx.lineTo(x+size,y+size); ctx.lineTo(x,y+size); ctx.lineTo(x,y); ctx.stroke()
      if (selectedIds?.has(el.id)) { ctx.setStrokeStyle('#7c3aed'); ctx.setLineWidth(2); ctx.beginPath(); ctx.moveTo(x+1,y+5); ctx.lineTo(x+4,y+8); ctx.lineTo(x+9,y+1); ctx.stroke() }
      ctx.restore()
    }
  }

  // Ties within a voice: element[i].tieStart connects note i → i+1.
  for (const b of built) {
    for (let i = 0; i < b.realCount - 1; i++) {
      if (!b.elements[i]?.tieStart) continue
      if (!b.notes[i] || !b.notes[i + 1]) continue
      try {
        new StaveTie({
          firstNote: b.notes[i],
          lastNote: b.notes[i + 1],
        })
          .setContext(ctx)
          .draw()
      } catch {
        /* ignore tie failures */
      }
    }
  }

  // Slurs within a voice: slurStart … the next slurStop.
  for (const b of built) {
    for (let i = 0; i < b.realCount; i++) {
      if (!b.elements[i]?.slurStart) continue
      let j = i + 1
      while (j < b.realCount && !b.elements[j]?.slurStop) j++
      const to = Math.min(j, b.realCount - 1)
      if (to > i && b.notes[i] && b.notes[to]) {
        try {
          new Curve(b.notes[i], b.notes[to], {}).setContext(ctx).draw()
        } catch {
          /* ignore slur failures */
        }
      }
    }
  }

  // Dynamics drawn under the staff at the note's x.
  {
    const dynY = stave.getYForLine(4) + 22
    for (const b of built) {
      for (let i = 0; i < b.realCount; i++) {
        const dyn = b.elements[i]?.dynamic
        if (!dyn || !b.notes[i]) continue
        let dx: number
        try {
          dx = b.notes[i].getAbsoluteX()
        } catch {
          continue
        }
        ctx.save()
        ctx.setFont('Georgia', 13, 'bold')
        ctx.setFillStyle(fg)
        ctx.fillText(dyn, dx - 4, dynY)
        ctx.restore()
      }
    }
  }

  // Insertion caret: a vertical line at the cursor's position in its voice.
  if (isCursorCell) {
    const cv = built.find((b) => b.voiceIndex === cursor.voiceIndex)
    let caretX: number | null = null
    try {
      if (cv?.previewNote) {
        // Preview sits exactly at the insertion point.
        caretX = cv.previewNote.getAbsoluteX() - 7
      } else if (cv && cv.realCount > 0) {
        if (cursor.elementIndex < cv.realCount) {
          caretX = cv.notes[cursor.elementIndex].getAbsoluteX() - 7
        } else {
          caretX = cv.notes[cv.realCount - 1].getAbsoluteX() + 20
        }
      } else {
        caretX = stave.getNoteStartX()
      }
    } catch {
      caretX = null
    }
    if (caretX != null) {
      const top = stave.getYForLine(0) - 8
      const bottom = stave.getYForLine(4) + 8
      ctx.save()
      ctx.setStrokeStyle(CARET_COLOR)
      ctx.setLineWidth(2)
      ctx.beginPath()
      ctx.moveTo(caretX, top)
      ctx.lineTo(caretX, bottom)
      ctx.stroke()
      ctx.restore()
    }
  }

  // Per-voice, per-note hitboxes (real committed notes only).
  const hits: ElementHit[] = []
  const PAD_R = 26
  const HIT_SNAP = 12
  const startX = stave.getNoteStartX()
  for (const b of built) {
    for (let i = 0; i < b.realCount; i++) {
      const note = b.notes[i]
      if (!note) break
      let xi: number
      try {
        xi = note.getAbsoluteX()
      } catch {
        continue
      }
      const prev = i > 0 ? b.notes[i - 1].getAbsoluteX() : startX
      const next = i < b.realCount - 1 ? b.notes[i + 1].getAbsoluteX() : xi + PAD_R
      const left = i === 0 ? startX : (prev + xi) / 2
      const right =
        i === b.realCount - 1 ? next : (xi + next) / 2
      hits.push({
        voiceIndex: b.voiceIndex,
        elementIndex: i,
        x: left - HIT_SNAP,
        w: Math.max(8, right - left) + HIT_SNAP * 2,
        checkX: b.notes[i].getAbsoluteX() + 8,
        checkY: b.notes[i].getYs()[0] - 5,
      })
    }
  }
  return hits
}
