import { useEffect, useMemo, useRef, useState } from 'react'
import type { Clef, TimeSignature } from './types/score'
import { useSettings } from './state/useSettings'
import { useScore } from './state/useScore'
import { useLibrary } from './state/useLibrary'
import { useInputState } from './state/useInputState'
import { usePlayback } from './state/usePlayback'
import { ensureMusicFont, type MusicFontName } from './render/fonts'
import {
  makeNote,
  makePitch,
  voiceUsedWhole,
  addPart,
  removePart,
  movePart,
  setMeasureClef,
  setMeasureKey,
  setMeasureTime,
  cloneElements,
  insertGroups,
  updateElement,
  toggleArticulation,
  transposeScore,
  setMeasureTempo,
  tempoTimeline,
  timeTimeline,
  keyTimeline,
  insertAutoMark,
  deleteMark,
} from './model/score'
import type { NoteElement, Score } from './types/score'
import type { ClickTarget } from './render/VexRenderer'
import { rangeSelectionIds, selectedElements } from './types/editor'
import type { SelPos } from './types/editor'
import type { InstrumentPreset } from './model/instruments'
import {
  midiToPitch,
  pitchToMidi,
  midiToFreq,
  respellPitch,
} from './model/pitch'
import { playTone, playPartTone } from './audio/preview'
import { toConcertScore } from './model/concert'
import { setMeasureRepeat, expandGroups } from './model/score'
import { midiToPitchSpelled, shiftFifths, keyAlterForStep } from './model/pitch'
import {
  durationToWholeFraction,
  measureCapacityWhole,
  wouldOverflow,
  ladderStep,
  NOTE_GLYPH,
} from './model/duration'
import { exportMusicXML, importMusicXML } from './io/musicxml'
import { exportMIDI } from './io/midi'
import { importMIDI } from './io/midiImport'
import { exportPDF } from './io/pdf'
import { renderScore } from './audio/render'
import { encodeWav, encodeMp3 } from './audio/encode'
import { downloadText, downloadBytes } from './io/download'
import { TopBar } from './components/TopBar'
import { StaffArea } from './components/StaffArea'
import { InputArea } from './components/input/InputArea'
import { CursorBar } from './components/input/CursorBar'
import { DrawerRail, type DrawerDef } from './components/Drawer/DrawerRail'
import { SymbolDrawer } from './components/Drawer/SymbolDrawer'
import { MeasureDrawer } from './components/Drawer/MeasureDrawer'
import { ClefKeyIcon } from './components/Drawer/ClefKeyIcon'
import { SelectionDrawer } from './components/Drawer/SelectionDrawer'
import { ExpressionDrawer } from './components/Drawer/ExpressionDrawer'
import { ZoomDrawer } from './components/Drawer/ZoomDrawer'
import { PlaybackDrawer } from './components/Drawer/PlaybackDrawer'
import { ScoreManager } from './components/ScoreManager'
import { FileManager } from './components/FileManager'
import { AutosavePanel } from './components/AutosavePanel'
import { PrintPreview } from './components/PrintPreview'

function updateVoice(score: Score, partIndex: number, measureIndex: number, voiceIndex: number, voice: NoteElement[]): Score {
  const parts = score.parts.map((part, pi) => pi !== partIndex ? part : ({
    ...part,
    measures: part.measures.map((measure, mi) => mi !== measureIndex ? measure : ({
      ...measure,
      voices: measure.voices.map((current, vi) => vi === voiceIndex ? voice : current),
    })),
  }))
  return { ...score, parts }
}

export default function App() {
  const { settings, update } = useSettings()
  const library = useLibrary()
  const score = useScore(library.currentId, settings.snapshotIntervalMin)
  const input = useInputState(settings.inputMethod)
  const playback = usePlayback()
  const displayScore = useMemo(() => settings.pitchView === 'concert' ? toConcertScore(score.score) : score.score, [score.score, settings.pitchView])
  const [showFiles, setShowFiles] = useState(false)
  const [showManager, setShowManager] = useState(false)
  const [showAutosave, setShowAutosave] = useState(false)
  const currentFileName = library.files.find(f => f.id === library.currentId)?.name ?? score.score.fileName
  useEffect(() => { if (score.saveInfo.at !== null) library.touch(library.currentId, score.saveInfo.at) }, [score.saveInfo.at, library.currentId])
  const [showPreview, setShowPreview] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  // Zen mode hides all chrome so only the staff shows (more room to read).
  const [zen, setZen] = useState(false)
  const [swipeEdit, setSwipeEdit] = useState(false)
  const [swipeInfo, setSwipeInfo] = useState<{ title: string; sub: string } | null>(null)
  const [pastePending, setPastePending] = useState(false)
  const [movePartPicker, setMovePartPicker] = useState(false)
  const swipeInfoTimer = useRef<number | null>(null)

  function showSwipeInfo(info: { title: string; sub: string }) {
    if (swipeInfoTimer.current !== null) window.clearTimeout(swipeInfoTimer.current)
    swipeInfoTimer.current = null
    setSwipeInfo(info)
  }
  function endSwipeInfo() {
    if (swipeInfoTimer.current !== null) window.clearTimeout(swipeInfoTimer.current)
    swipeInfoTimer.current = window.setTimeout(() => {
      setSwipeInfo(null)
      swipeInfoTimer.current = null
    }, 900)
  }
  useEffect(() => () => { if (swipeInfoTimer.current !== null) window.clearTimeout(swipeInfoTimer.current) }, [])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const [activeFont, setActiveFont] = useState<MusicFontName>('Bravura')
  useEffect(() => {
    let alive = true
    ensureMusicFont(settings.musicFont).then((f) => {
      if (alive) setActiveFont(f)
    })
    return () => {
      alive = false
    }
  }, [settings.musicFont])

  // Effective key signature at the cursor measure (follows mid-piece changes).
  const effKeyFifths = useMemo(
    () =>
      keyTimeline(score.score)[input.cursor.measureIndex] ??
      score.score.keyFifths,
    [score.score, input.cursor.measureIndex],
  )

  const inputConcert = settings.solfegeView === 'concert'
  const partTranspose = score.score.parts[input.cursor.partIndex]?.transpose ?? 0
  const letterShift = settings.letterView === settings.solfegeView ? 0 : settings.letterView === 'concert' ? partTranspose : -partTranspose
  const letterPreferFlat = (settings.letterView === 'concert' ? shiftFifths(effKeyFifths, partTranspose) : effKeyFifths) < 0

  // Alteration for the picker's current note: an explicit ♯/♭/♮ wins, otherwise
  // the pitch follows the key signature (so "ファ" in ト長調 enters F♯, and the
  // ♮ button is needed to force a natural).
  function currentAlter(): number {
    const p = input.picker
    if (p.natural) return 0
    if (p.sharp) return 1
    if (p.flat) return -1
    return keyAlterForStep(inputConcert ? shiftFifths(effKeyFifths, score.score.parts[input.cursor.partIndex]?.transpose ?? 0) : effKeyFifths, p.step)
  }

  // Key-aware preview note (supersedes the key-blind one from useInputState).
  const previewNote = useMemo<NoteElement>(
    () => ({
      id: 'preview',
      kind: 'note',
      pitches: [
        makePitch(input.picker.step, input.picker.octave, currentAlter()),
      ],
      duration: input.buildDuration(),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [input.picker, effKeyFifths, input.buildDuration, inputConcert, score.score.parts[input.cursor.partIndex]?.transpose],
  )

  // Does dropping the previewed note into the cursor's voice overflow the bar?
  const previewOverflow = useMemo(() => {
    const part = score.score.parts[input.cursor.partIndex]
    const measure = part?.measures[input.cursor.measureIndex]
    const voice = measure?.voices[input.cursor.voiceIndex]
    const used = voice ? voiceUsedWhole(voice) : 0
    // Effective time at this measure (mid-piece changes persist forward).
    const time =
      timeTimeline(score.score)[input.cursor.measureIndex] ?? score.score.time
    return wouldOverflow(used, durationToWholeFraction(previewNote.duration), time)
  }, [score.score, input.cursor, previewNote])

  const overflowWhole = useMemo(() => {
    const part = score.score.parts[input.cursor.partIndex]
    const voice = part?.measures[input.cursor.measureIndex]?.voices[input.cursor.voiceIndex]
    const time = timeTimeline(score.score)[input.cursor.measureIndex] ?? score.score.time
    const used = voice ? voiceUsedWhole(voice) : 0
    const cap = measureCapacityWhole(time)
    const contentOverflow = Math.max(0, used - cap)
    const previewExcess = input.mode === 'normal' && input.selectedIds.size === 0
      ? Math.max(0, used + durationToWholeFraction(previewNote.duration) - cap) - contentOverflow
      : 0
    return contentOverflow + previewExcess
  }, [score.score, input.cursor, previewNote, input.mode, input.selectedIds])

  // Keep the cursor inside the current score's bounds. Undo/redo and measure
  // deletion edit the score without touching the cursor, which could otherwise
  // leave it pointing past the end (e.g. "5/4小節").
  useEffect(() => {
    input.setCursor((c) => {
      const parts = score.score.parts
      if (parts.length === 0) return c
      const pi = Math.min(c.partIndex, parts.length - 1)
      const measures = parts[pi].measures
      const mi = Math.min(c.measureIndex, Math.max(0, measures.length - 1))
      const voices = measures[mi]?.voices ?? []
      const vi = Math.min(c.voiceIndex, Math.max(0, voices.length - 1))
      const ei = Math.min(c.elementIndex, voices[vi]?.length ?? 0)
      if (
        pi === c.partIndex &&
        mi === c.measureIndex &&
        vi === c.voiceIndex &&
        ei === c.elementIndex
      ) {
        return c // already valid — return same ref so React bails out
      }
      return { partIndex: pi, measureIndex: mi, voiceIndex: vi, elementIndex: ei }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score.score])

  function handleCellClick(
    partIndex: number,
    measureIndex: number,
    target?: ClickTarget,
  ) {
    const measure = score.score.parts[partIndex]?.measures[measureIndex]

    if (pastePending) {
      const voiceIndex = target?.voiceIndex ?? Math.min(input.cursor.voiceIndex, (measure?.voices.length ?? 1) - 1)
      const elementIndex = target?.elementIndex ?? (measure?.voices[voiceIndex]?.length ?? 0)
      const destination = { partIndex, measureIndex, voiceIndex, elementIndex }
      input.setCursor(destination)
      pasteAt(destination.partIndex, destination.voiceIndex, destination.measureIndex, destination.elementIndex)
      setPastePending(false)
      return
    }

    // Select mode: tap a note to set/extend the selection; tap empty space to
    // just move the cursor (e.g. to position a paste target) — selection kept.
    if (input.mode === 'select') {
      if (target) {
        const pos: SelPos = { partIndex, measureIndex, voiceIndex: target.voiceIndex, elementIndex: target.elementIndex }
        input.setSelectionRange(prev => {
          const next = prev ? { ...prev, focus: pos } : { anchor: pos, focus: null }
          input.setSelectedIds(rangeSelectionIds(score.score, next, input.selGranularity))
          return next
        })
        input.setCursor({ partIndex, measureIndex, ...target })
      } else {
        const voiceCount = measure ? measure.voices.length : 1
        const voiceIndex = Math.min(input.cursor.voiceIndex, voiceCount - 1)
        const voice = measure?.voices[voiceIndex]
        input.setCursor({
          partIndex,
          measureIndex,
          voiceIndex,
          elementIndex: voice ? voice.length : 0,
        })
      }
      return
    }

    // Eraser mode: tapping a specific note removes it immediately.
    if (input.mode === 'eraser' && target) {
      score.removeAt({
        partIndex,
        measureIndex,
        voiceIndex: target.voiceIndex,
        elementIndex: target.elementIndex,
      })
      input.setCursor({ partIndex, measureIndex, ...target })
      return
    }
    if (target) {
      // Land the cursor on the tapped note (its voice).
      input.setCursor({ partIndex, measureIndex, ...target })
      return
    }
    // Empty area: keep the active voice (clamped) and go to its end.
    const voiceCount = measure ? measure.voices.length : 1
    const voiceIndex = Math.min(input.cursor.voiceIndex, voiceCount - 1)
    const voice = measure?.voices[voiceIndex]
    input.setCursor({
      partIndex,
      measureIndex,
      voiceIndex,
      elementIndex: voice ? voice.length : 0,
    })
  }

  function jumpToPart(partIndex: number) {
    input.setCursor(cursor => ({ ...cursor, partIndex: Math.min(partIndex, score.score.parts.length - 1) }))
  }

  function clearVoice(partIndex: number, voiceIndex: number) {
    const part = score.score.parts[partIndex]
    if (!part) return
    const count = part.measures.reduce((sum, measure) => sum + (measure.voices[voiceIndex]?.length ?? 0), 0)
    const label = `${part.name} ${voiceIndex + 1}声部`
    if (!count || !window.confirm(`${label} の全音符（${count}個）を削除しますか？`)) return
    score.mutate(s => ({ ...s, parts: s.parts.map((p, pi) => pi !== partIndex ? p : ({ ...p, measures: p.measures.map(m => ({ ...m, voices: m.voices.map((voice, vi) => vi === voiceIndex ? [] : voice) })) })) }))
  }

  function clearMeasure(measureIndex: number) {
    const count = score.score.parts.reduce((sum, part) => sum + (part.measures[measureIndex]?.voices.reduce((n, voice) => n + voice.length, 0) ?? 0), 0)
    if (!count || !window.confirm(`${measureIndex + 1}小節目の全パートの音符（${count}個）を削除しますか？`)) return
    score.mutate(s => ({ ...s, parts: s.parts.map(part => ({ ...part, measures: part.measures.map((m, mi) => mi !== measureIndex ? m : ({ ...m, voices: m.voices.map(() => []) })) })) }))
  }

  // Delete the note at the cursor (or the last note if the cursor sits at the
  // append position) within the active voice. Used by the 削除 buttons.
  // Backspace-style: removes the note immediately *before* the caret and steps
  // the caret back (at a measure start, reaches into the previous measure).
  function commitDelete() {
    if (input.selectedIds.size) {
      const ids = input.selectedIds
      score.mutate(s=>({...s,parts:s.parts.map(p=>({...p,measures:p.measures.map(m=>({...m,voices:m.voices.map(v=>v.filter(e=>!ids.has(e.id)))}))}))}))
      input.setSelectedIds(new Set()); input.setSelectionRange(null)
      return
    }
    const cur = input.cursor
    const part = score.score.parts[cur.partIndex]
    if (!part) return
    if (cur.elementIndex > 0) {
      const target = cur.elementIndex - 1
      score.removeAt({ ...cur, elementIndex: target })
      input.setCursor((c) => ({ ...c, elementIndex: target }))
    } else if (cur.measureIndex > 0) {
      const pm = cur.measureIndex - 1
      const len = part.measures[pm]?.voices[cur.voiceIndex]?.length ?? 0
      if (len > 0) {
        score.removeAt({
          partIndex: cur.partIndex,
          measureIndex: pm,
          voiceIndex: cur.voiceIndex,
          elementIndex: len - 1,
        })
      }
      input.setCursor((c) => ({
        ...c,
        measureIndex: pm,
        elementIndex: Math.max(0, len - 1),
      }))
    }
  }

  // Insert an element at the cursor. When the measure becomes full, advance the
  // cursor to the next measure (auto-appending one if we're at the end).
  function commitElement(element: NoteElement) {
    const cur = input.cursor
    const measure = score.score.parts[cur.partIndex]?.measures[cur.measureIndex]
    const voice = measure?.voices[cur.voiceIndex]
    const time =
      timeTimeline(score.score)[cur.measureIndex] ?? score.score.time
    const used = voice ? voiceUsedWhole(voice) : 0
    const added = durationToWholeFraction(element.duration)
    // Only auto-advance to the next measure when appending at the end and the
    // bar is now full — never when inserting in the middle (that would jump the
    // cursor away mid-edit).
    const atEnd = !voice || cur.elementIndex >= voice.length
    const full = atEnd && used + added >= measureCapacityWhole(time) - 1e-6

    score.insertAtAutoExpand(cur, element, full)
    if (full) {
      input.setCursor({
        partIndex: cur.partIndex,
        measureIndex: cur.measureIndex + 1,
        voiceIndex: cur.voiceIndex,
        elementIndex: 0,
      })
    } else {
      input.setCursor((c) => ({ ...c, elementIndex: c.elementIndex + 1 }))
    }
  }

  function commitNote() {
    const viewPitch = makePitch(input.picker.step, input.picker.octave, currentAlter())
    const part = score.score.parts[input.cursor.partIndex]
    const transpose = part?.transpose ?? 0
    const pitch = inputConcert && part ? midiToPitchSpelled(pitchToMidi(viewPitch) - transpose, effKeyFifths < 0) : viewPitch
    // Audible feedback at the sounding pitch (matches the keyboard preview).
    const partTranspose =
      score.score.parts[input.cursor.partIndex]?.transpose ?? 0
    playPartTone(score.score.parts[input.cursor.partIndex], pitchToMidi(pitch) + partTranspose)
    commitElement(makeNote([pitch], input.buildDuration()))
  }
  function commitRest() {
    commitElement(input.buildRest())
  }
  function commitMidi(midi: number) {
    const part = score.score.parts[input.cursor.partIndex]
    const transpose = part?.transpose ?? 0
    const written = inputConcert ? midi - transpose : midi
    commitElement(makeNote([midiToPitchSpelled(written, effKeyFifths < 0)], input.buildDuration()))
  }
  function selectSwipeTarget(t: ClickTarget & {partIndex:number;measureIndex:number}) { input.setSelectedIds(new Set()); input.setSelectionRange(null); input.setCursor({partIndex:t.partIndex,measureIndex:t.measureIndex,voiceIndex:t.voiceIndex,elementIndex:t.elementIndex}) }
  function onSwipePitch(t: ClickTarget & {partIndex:number;measureIndex:number}, steps:number) {
    selectSwipeTarget(t)
    const el=score.score.parts[t.partIndex]?.measures[t.measureIndex]?.voices[t.voiceIndex]?.[t.elementIndex]
    const part=score.score.parts[t.partIndex]
    if(el?.kind==='note'&&part) playPartTone(part,pitchToMidi(el.pitches[0])+steps+part.transpose)
    if (el?.kind === 'note' && el.pitches[0]) {
      const written = midiToPitch(pitchToMidi(el.pitches[0]) + steps)
      const displayed = settings.pitchView === 'concert' && part
        ? midiToPitch(pitchToMidi(written) + part.transpose)
        : written
      showSwipeInfo({ title: pitchLabel(displayed), sub: durationLabel(el.duration) })
    } else if (el) showSwipeInfo({ title: '休符', sub: durationLabel(el.duration) })
    transposeTargets(steps, t)
  }
  function onSwipeDuration(t: ClickTarget & {partIndex:number;measureIndex:number}, steps:number) {
    selectSwipeTarget(t)
    const original = score.score.parts[t.partIndex]?.measures[t.measureIndex]?.voices[t.voiceIndex]?.[t.elementIndex]
    let resultDuration = original?.duration
    score.mutate(s=>{let next=s;const dir=Math.sign(steps);for(let n=0;n<Math.abs(steps);n++){const el=next.parts[t.partIndex]?.measures[t.measureIndex]?.voices[t.voiceIndex]?.[t.elementIndex];if(!el)break;const d=ladderStep(el.duration,dir);if(!d)break;const voice=next.parts[t.partIndex].measures[t.measureIndex].voices[t.voiceIndex];const time=timeTimeline(next)[t.measureIndex]??next.time;if(voiceUsedWhole(voice)-durationToWholeFraction(el.duration)+durationToWholeFraction(d)>measureCapacityWhole(time)+1e-9)break;next=updateElement(next,t.partIndex,t.measureIndex,t.voiceIndex,t.elementIndex,x=>({...x,duration:d}))}return next})
    // Derive the accepted ladder result with the same capacity checks.
    if (original) {
      const voice = score.score.parts[t.partIndex].measures[t.measureIndex].voices[t.voiceIndex]
      const time = timeTimeline(score.score)[t.measureIndex] ?? score.score.time
      for (let n = 0; n < Math.abs(steps); n++) {
        const d = ladderStep(resultDuration!, Math.sign(steps))
        if (!d || voiceUsedWhole(voice) - durationToWholeFraction(original.duration) + durationToWholeFraction(d) > measureCapacityWhole(time) + 1e-9) break
        resultDuration = d
      }
      const pitch = original.kind === 'note' ? original.pitches[0] : null
      const part = score.score.parts[t.partIndex]
      const displayed = pitch && settings.pitchView === 'concert' && part
        ? midiToPitch(pitchToMidi(pitch) + part.transpose)
        : pitch
      showSwipeInfo({ title: displayed ? pitchLabel(displayed) : '休符', sub: durationLabel(resultDuration ?? original.duration) })
    }
  }
  function pitchLabel(p: {step:string;alter:number;octave:number}) { return `${p.step}${p.alter === 2 ? '𝄪' : p.alter === 1 ? '♯' : p.alter === -1 ? '♭' : p.alter === -2 ? '𝄫' : '♮'}${p.octave}` }
  function durationLabel(d: NoteElement['duration']) { return `${NOTE_GLYPH[d.value]}${'・'.repeat(d.dots)}` }
  function onNoteTap(t: ClickTarget & {partIndex:number;measureIndex:number}) { selectSwipeTarget(t); const el=score.score.parts[t.partIndex]?.measures[t.measureIndex]?.voices[t.voiceIndex]?.[t.elementIndex];if(el?.kind==='note'){const respelled=el.pitches.map(respellPitch);const part=score.score.parts[t.partIndex];const display=respelled[0]&&settings.pitchView==='concert'&&part?midiToPitch(pitchToMidi(respelled[0])+part.transpose):respelled[0];showSwipeInfo({title:display?pitchLabel(display):'休符',sub:durationLabel(el.duration)});score.mutate(s=>updateElement(s,t.partIndex,t.measureIndex,t.voiceIndex,t.elementIndex,x=>({...x,pitches:x.pitches.map(respellPitch)})))}else if(el)showSwipeInfo({title:'休符',sub:durationLabel(el.duration)}) }

  function switchMethod() {
    const next = input.method === 'picker' ? 'keyboard' : 'picker'
    input.setMethod(next)
    update({ inputMethod: next })
  }

  // ── Cursor navigation (precise repositioning a tap can't give on touch) ───
  // Step the insert point ±1 element within the active voice, wrapping to the
  // adjacent measure at the boundaries.
  function moveStep(delta: number) {
    input.setCursor((c) => {
      const part = score.score.parts[c.partIndex]
      if (!part) return c
      const lenAt = (mi: number) =>
        part.measures[mi]?.voices[c.voiceIndex]?.length ?? 0
      let mi = c.measureIndex
      let ei = Math.min(c.elementIndex, lenAt(mi)) + delta
      if (ei > lenAt(mi)) {
        if (mi + 1 < part.measures.length) {
          mi += 1
          ei = 0
        } else ei = lenAt(mi)
      } else if (ei < 0) {
        if (mi > 0) {
          mi -= 1
          ei = lenAt(mi)
        } else ei = 0
      }
      return { ...c, measureIndex: mi, elementIndex: ei }
    })
  }
  // Jump to the previous/next measure (cursor lands at that measure's end).
  function moveMeasure(delta: number) {
    input.setCursor((c) => {
      const part = score.score.parts[c.partIndex]
      if (!part) return c
      const mi = Math.max(
        0,
        Math.min(part.measures.length - 1, c.measureIndex + delta),
      )
      const vi = Math.min(c.voiceIndex, (part.measures[mi]?.voices.length ?? 1) - 1)
      const len = part.measures[mi]?.voices[vi]?.length ?? 0
      return { ...c, measureIndex: mi, voiceIndex: vi, elementIndex: len }
    })
  }
  // Re-pitch the target(s) by ±1 semitone — the whole selection when one
  // exists, otherwise the note under the cursor. Lets a wrong note (or a run)
  // be corrected in place instead of erased and re-entered. (step: +1 = up.)
  function transposeTargets(step: number, target?: ClickTarget & { partIndex: number; measureIndex: number }) {
    if (target) {
      score.mutate(s => updateElement(s, target.partIndex, target.measureIndex, target.voiceIndex, target.elementIndex, el => el.kind === 'note' ? { ...el, pitches: el.pitches.map(p => midiToPitch(pitchToMidi(p) + step)) } : el))
      return
    }
    applyToTargets((el) =>
      el.kind === 'note'
        ? {
            ...el,
            pitches: el.pitches.map((p) => midiToPitch(pitchToMidi(p) + step)),
          }
        : el,
    )
  }
  // ── Selection + clipboard ─────────────────────────────────────────────────
  const selected = useMemo(() => selectedElements(score.score, input.selectedIds), [score.score, input.selectedIds])

  function toggleSelect() {
    setSwipeEdit(false)
    input.setMode((m) => (m === 'select' ? 'normal' : 'select'))
  }
  function clearSelection() {
    input.setSelectedIds(new Set()); input.setSelectionRange(null)
  }

  // Resolve a marquee's note hits into a single-part/voice contiguous range
  // (the part+voice group with the most hits wins).
  function handleSelectRect(
    hits: {
      partIndex: number
      measureIndex: number
      voiceIndex: number
      elementIndex: number
    }[],
  ) {
    if (hits.length === 0) {
      input.setSelectedIds(new Set()); input.setSelectionRange(null)
      return
    }
    const groups = new Map<string, typeof hits>()
    for (const h of hits) {
      const k = `${h.partIndex}:${h.voiceIndex}`
      const arr = groups.get(k)
      if (arr) arr.push(h)
      else groups.set(k, [h])
    }
    const best = [...groups.values()].reduce((a, b) =>
      b.length > a.length ? b : a,
    )

    const before = (
      p: { measureIndex: number; elementIndex: number },
      q: { measureIndex: number; elementIndex: number },
    ) =>
      p.measureIndex < q.measureIndex ||
      (p.measureIndex === q.measureIndex && p.elementIndex <= q.elementIndex)
    let min = best[0]
    let max = best[0]
    for (const h of best) {
      if (before(h, min)) min = h
      if (before(max, h)) max = h
    }
    const anchor: SelPos = {partIndex:best[0].partIndex,voiceIndex:best[0].voiceIndex,measureIndex:min.measureIndex,elementIndex:min.elementIndex}
    const focus: SelPos = {partIndex:best[0].partIndex,voiceIndex:best[0].voiceIndex,measureIndex:max.measureIndex,elementIndex:max.elementIndex}
    input.setSelectionRange({anchor,focus}); input.setSelectedIds(rangeSelectionIds(score.score,{anchor,focus},input.selGranularity))
    input.setCursor({
      partIndex: best[0].partIndex,
      measureIndex: max.measureIndex,
      voiceIndex: best[0].voiceIndex,
      elementIndex: max.elementIndex,
    })
  }
  function copySelection() {
    if (!selected.length) return
    const byMeasure = new Map<number, NoteElement[]>()
    selected.forEach(x => { const a=byMeasure.get(x.measureIndex)??[]; a.push(x.element); byMeasure.set(x.measureIndex,a) })
    const lo=Math.min(...selected.map(x=>x.measureIndex)), hi=Math.max(...selected.map(x=>x.measureIndex))
    const groups=Array.from({length:hi-lo+1},(_,i)=>byMeasure.get(lo+i)??[])
    if (groups.some((g) => g.length > 0)) {
      input.setClipboard(groups.map((g) => cloneElements(g)))
    }
  }
  function cutSelection() {
    if (!selected.length) return
    const byMeasure = new Map<number, NoteElement[]>()
    selected.forEach(x => { const a=byMeasure.get(x.measureIndex)??[]; a.push(x.element); byMeasure.set(x.measureIndex,a) })
    const lo=Math.min(...selected.map(x=>x.measureIndex)), hi=Math.max(...selected.map(x=>x.measureIndex))
    const groups=Array.from({length:hi-lo+1},(_,i)=>byMeasure.get(lo+i)??[])
    if (!groups.some((g) => g.length > 0)) return
    input.setClipboard(groups.map((g) => cloneElements(g)))
    const ids=new Set(selected.map(x=>x.element.id))
    score.mutate(s=>({...s,parts:s.parts.map(p=>({...p,measures:p.measures.map(m=>({...m,voices:m.voices.map(v=>v.filter(e=>!ids.has(e.id)))}))}))}))
    input.setSelectedIds(new Set()); input.setSelectionRange(null)
  }
  function pasteClipboard() {
    if (!input.clipboard?.length) return
    setPastePending(true)
  }
  function pasteAt(partIndex: number, voiceIndex: number, measureIndex: number, elementIndex: number) {
    const clip = input.clipboard
    if (!clip?.length) return
    const groups = clip.map((g) => cloneElements(g))
    score.mutate((initial) => {
      let s = initial
      for (let k = 0; k < groups.length; k++) {
        const mi = measureIndex + k
        while ((s.parts[partIndex]?.measures.length ?? 0) <= mi) s = insertGroups(s, partIndex, voiceIndex, mi, 0, [[]])
        const existing = s.parts[partIndex]?.measures[mi]?.voices[voiceIndex] ?? []
        const start = k === 0 ? Math.max(0, Math.min(elementIndex, existing.length)) : 0
        const count = groups[k].length
        const next = [...existing]
        if (count) next.splice(start, Math.min(count, Math.max(0, next.length - start)), ...groups[k])
        s = updateVoice(s, partIndex, mi, voiceIndex, next)
      }
      return s
    })
    // Land the cursor after the pasted content (end of the last pasted measure).
    const lastIdx = groups.length - 1
    const lastGroup = groups[lastIdx] ?? []
    input.setCursor({partIndex,voiceIndex,measureIndex:measureIndex+lastIdx,elementIndex:lastIdx===0?elementIndex+lastGroup.length:lastGroup.length})
    clearSelection()
  }
  function pasteRepeated(n:number){const clip=input.clipboard;if(!clip?.length)return;const groups=expandGroups(clip,n).map(g=>cloneElements(g));const cur=input.cursor;score.mutate(s=>insertGroups(s,cur.partIndex,cur.voiceIndex,cur.measureIndex,cur.elementIndex,groups));const last=groups.length-1;input.setCursor(c=>({...c,measureIndex:c.measureIndex+last,elementIndex:groups[last]?.length??0}))}
  function deleteSelection() {
    const ids = new Set(selected.map(x=>x.element.id))
    if (!ids.size) return
    score.mutate(s=>({...s,parts:s.parts.map(p=>({...p,measures:p.measures.map(m=>({...m,voices:m.voices.map(v=>v.filter(e=>!ids.has(e.id)))}))}))}))
    clearSelection()
  }
  function duplicateSelection() {
    if (!selected.length) return
    const cells = new Map<string, typeof selected>()
    selected.forEach(x=>{const key=`${x.partIndex}:${x.measureIndex}:${x.voiceIndex}`;const cell=cells.get(key)??[];cell.push(x);cells.set(key,cell)})
    score.mutate(initial=>{
      let next=initial
      for (const cell of cells.values()) {
        const first=cell[0], current=next.parts[first.partIndex]?.measures[first.measureIndex]?.voices[first.voiceIndex]
        if (!current) continue
        const at=Math.max(...cell.map(x=>x.elementIndex))+1
        const copies=cloneElements(cell.sort((a,b)=>a.elementIndex-b.elementIndex).map(x=>x.element))
        const voice=[...current]; voice.splice(at,0,...copies)
        next=updateVoice(next,first.partIndex,first.measureIndex,first.voiceIndex,voice)
      }
      return next
    })
  }
  function moveSelectionToPart(destinationPart: number) {
    const ids = new Set(selected.map(x=>x.element.id))
    if (!ids.size || selected.every(x=>x.partIndex===destinationPart)) return
    score.mutate(s=>{
      const moving = selected
      let next: Score = {...s,parts:s.parts.map(p=>({...p,measures:p.measures.map(m=>({...m,voices:m.voices.map(v=>v.filter(e=>!ids.has(e.id)))}))}))}
      const byCell = new Map<string, typeof moving>()
      moving.forEach(x=>{const key=`${x.measureIndex}:${x.voiceIndex}`;const list=byCell.get(key)??[];list.push(x);byCell.set(key,list)})
      for (const items of byCell.values()) {
        const first=items[0], mi=first.measureIndex, vi=first.voiceIndex
        const target=next.parts[destinationPart]?.measures[mi]?.voices[vi]
        if (!target) continue
        const merged=[...target,...items.map(x=>x.element)]
        next=updateVoice(next,destinationPart,mi,vi,merged)
      }
      return next
    })
    clearSelection(); setMovePartPicker(false)
  }

  // ── Expression marks (apply to selection, else cursor note) ───────────────
  function applyToTargets(fn: (el: NoteElement) => NoteElement) {
    if (selected.length) {
      score.mutate((s) => {
        let next: Score = s
        for (const x of selected) next = updateElement(next,x.partIndex,x.measureIndex,x.voiceIndex,x.elementIndex,fn)
        return next
      })
      return
    }
    const cur = input.cursor
    const voice =
      score.score.parts[cur.partIndex]?.measures[cur.measureIndex]?.voices[
        cur.voiceIndex
      ]
    if (!voice || voice.length === 0) return
    const idx =
      cur.elementIndex < voice.length ? cur.elementIndex : voice.length - 1
    score.mutate((s) =>
      updateElement(s, cur.partIndex, cur.measureIndex, cur.voiceIndex, idx, fn),
    )
  }
  function articulate(code: string) {
    applyToTargets((el) => toggleArticulation(el, code))
  }
  function toggleTie() {
    applyToTargets((el) =>
      el.kind === 'note' ? { ...el, tieStart: !el.tieStart } : el,
    )
  }

  // Dynamics attach to a single note (selection start, else cursor note).
  function setDynamic(code: string) {
    let pi: number
    let mi: number
    let vi: number
    let ei: number
    if (selected.length) {
      ;({partIndex:pi,voiceIndex:vi,measureIndex:mi,elementIndex:ei}=selected[0])
    } else {
      pi = input.cursor.partIndex
      mi = input.cursor.measureIndex
      vi = input.cursor.voiceIndex
      const voice = score.score.parts[pi]?.measures[mi]?.voices[vi]
      if (!voice || voice.length === 0) return
      ei =
        input.cursor.elementIndex < voice.length
          ? input.cursor.elementIndex
          : voice.length - 1
    }
    score.mutate((s) =>
      updateElement(s, pi, mi, vi, ei, (el) =>
        el.kind === 'note'
          ? { ...el, dynamic: el.dynamic === code ? undefined : code }
          : el,
      ),
    )
  }

  // Slur the selected range (start on first, stop on last).
  function addSlur() {
    if (!selected.length) return
    score.mutate((s) => {
      let next = s
      const first=selected[0], last=selected[selected.length-1]
      next=updateElement(next,first.partIndex,first.measureIndex,first.voiceIndex,first.elementIndex,el=>el.kind==='note'?{...el,slurStart:true}:el)
      next=updateElement(next,last.partIndex,last.measureIndex,last.voiceIndex,last.elementIndex,el=>el.kind==='note'?{...el,slurStop:true}:el)
      return next
    })
  }

  // ── Ensemble (score manager) ──────────────────────────────────────────────
  function handleAddPart(preset: InstrumentPreset) {
    score.mutate((s) => addPart(s, preset))
  }
  function handleRemovePart(index: number) {
    if (score.score.parts.length <= 1) return
    score.mutate((s) => removePart(s, index))
    const newLen = score.score.parts.length - 1
    input.setCursor((c) => {
      let pi = c.partIndex
      if (index < pi) pi -= 1
      else if (index === pi) pi = Math.min(pi, newLen - 1)
      pi = Math.max(0, Math.min(pi, newLen - 1))
      return { ...c, partIndex: pi, elementIndex: 0 }
    })
  }
  function handleMovePart(from: number, to: number) {
    score.mutate((s) => movePart(s, from, to))
    input.setCursor((c) => {
      let pi = c.partIndex
      if (pi === from) pi = to
      else if (from < pi && pi <= to) pi -= 1
      else if (to <= pi && pi < from) pi += 1
      return { ...c, partIndex: pi }
    })
  }

  const measureCount = Math.max(
    1,
    ...score.score.parts.map((p) => p.measures.length),
  )

  const cursorMeasure =
    score.score.parts[input.cursor.partIndex]?.measures[
      input.cursor.measureIndex
    ]

  function insertMeasure() {
    score.insertMeasure(input.cursor.measureIndex)
  }
  function deleteMeasure() {
    if (measureCount <= 1) return
    score.removeMeasure(input.cursor.measureIndex)
    const newMax = measureCount - 1
    input.setCursor((c) => ({
      ...c,
      measureIndex: Math.min(c.measureIndex, newMax - 1),
      elementIndex: 0,
    }))
  }

  function safeName() {
    return score.score.fileName.replace(/[\\/:*?"<>|]/g, '_') || 'score'
  }

  function exportXML() {
    const xml = exportMusicXML(score.score)
    downloadText(
      `${safeName()}.musicxml`,
      xml,
      'application/vnd.recordare.musicxml+xml',
    )
  }

  function exportMidi() {
    const bytes = exportMIDI(score.score)
    downloadBytes(`${safeName()}.mid`, bytes, 'audio/midi')
  }

  function exportPdf() {
    try {
      exportPDF(displayScore, `${safeName()}.pdf`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setToast(`PDF書き出しに失敗しました: ${msg}`)
    }
  }

  const [rendering, setRendering] = useState(false)
  async function exportAudio(kind: 'wav' | 'mp3') {
    if (rendering) return
    setRendering(true)
    try {
      const buffer = await renderScore(score.score, settings.partMix)
      if (kind === 'wav') {
        downloadBytes(`${safeName()}.wav`, encodeWav(buffer), 'audio/wav')
      } else {
        downloadBytes(`${safeName()}.mp3`, encodeMp3(buffer), 'audio/mpeg')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setToast(`音声の書き出しに失敗しました: ${msg}`)
    } finally {
      setRendering(false)
    }
  }

  function importXML(file: File) {
    file
      .text()
      .then((text) => {
        const imported = importMusicXML(text)
        const base = file.name.replace(/\.(xml|musicxml)$/i, '')
        library.createFile(imported.title || imported.fileName || base, null, imported)
        input.setCursor({
          partIndex: 0,
          measureIndex: 0,
          voiceIndex: 0,
          elementIndex: 0,
        })
        setToast('新しいファイルとして読み込みました')
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err)
        setToast(`読み込みに失敗しました: ${msg}`)
      })
  }

  function importMidiFile(file: File) {
    file
      .arrayBuffer()
      .then((buf) => {
        const imported = importMIDI(new Uint8Array(buf))
        imported.fileName = file.name.replace(/\.midi?$/i, '') || 'imported'
        library.createFile(imported.fileName, null, imported)
        input.setCursor({
          partIndex: 0,
          measureIndex: 0,
          voiceIndex: 0,
          elementIndex: 0,
        })
        setToast('新しいファイルとして読み込みました')
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err)
        setToast(`MIDIの読み込みに失敗しました: ${msg}`)
      })
  }

  const drawers: DrawerDef[] = [
    {
      id: 'symbols',
      label: '記号',
      icon: (
        <ClefKeyIcon color={settings.theme === 'dark' ? '#e8eaee' : '#16181d'} />
      ),
      content: (
        <SymbolDrawer
          score={score.score}
          cursorPartIndex={input.cursor.partIndex}
          cursorMeasureIndex={input.cursor.measureIndex}
          onSetClef={(pi, clef: Clef) => score.updatePartMeta(pi, { clef })}
          onSetMeasureClef={(pi, mi, clef: Clef) =>
            score.mutate((s) => setMeasureClef(s, pi, mi, clef))
          }
          onSetKey={(keyFifths) => score.updateMeta({ keyFifths })}
          onSetMeasureKey={(mi, fifths) =>
            score.mutate((s) => setMeasureKey(s, mi, fifths))
          }
          onSetTime={(time: TimeSignature) => score.updateMeta({ time })}
          onSetMeasureTime={(mi, time: TimeSignature) =>
            score.mutate((s) => setMeasureTime(s, mi, time))
          }
          onTranspose={(semi) => score.mutate((s) => transposeScore(s, semi))}
        />
      ),
    },
    {
      id: 'measures',
      label: '小節',
      icon: '⊞',
      content: (
        <MeasureDrawer
          measureCount={measureCount}
          cursorMeasureIndex={input.cursor.measureIndex}
          onAppendMany={(n) => score.addMeasures(n)}
          onInsertAfter={insertMeasure}
          onDelete={deleteMeasure}
          currentMark={score.score.marks?.[input.cursor.measureIndex]}
          onAutoMark={()=>score.updateMeta({marks:insertAutoMark(score.score.marks,input.cursor.measureIndex)})}
          onSetCustomMark={(text)=>score.updateMeta({marks:{...(score.score.marks??{}),[input.cursor.measureIndex]:text}})}
          onDeleteMark={()=>score.updateMeta({marks:deleteMark(score.score.marks,input.cursor.measureIndex)})}
          currentRepeat={cursorMeasure?.repeat} canRepeat1={input.cursor.measureIndex>=1} canRepeat2={input.cursor.measureIndex>=3}
          onSetRepeat={(r)=>{score.mutate(s=>setMeasureRepeat(s,input.cursor.measureIndex,r));if(r)setToast(`${input.cursor.measureIndex+1}小節目を繰り返し記号にしました（元の小節のコピーが入っています）`)}}
        />
      ),
    },
    {
      id: 'selection',
      label: '選択',
      icon: '✂',
      content: (
        <SelectionDrawer
          mode={input.mode}
          onToggleSelect={toggleSelect}
          hasClipboard={!!input.clipboard && input.clipboard.length > 0}
          hasSelection={input.selectedIds.size > 0}
          onPaste={pasteClipboard}
          onPasteRepeated={pasteRepeated}
          activePart={score.score.parts[input.cursor.partIndex]?.name ?? 'パート'}
          activeVoiceIndex={input.cursor.voiceIndex}
          activeMeasureIndex={input.cursor.measureIndex}
          onClearPart={() => clearVoice(input.cursor.partIndex, input.cursor.voiceIndex)}
          onClearMeasure={() => clearMeasure(input.cursor.measureIndex)}
        />
      ),
    },
    {
      id: 'expression',
      label: '表現',
      icon: '＞',
      content: (
        <ExpressionDrawer
          onArticulate={articulate}
          onTie={toggleTie}
          onSlur={addSlur}
          onDynamic={setDynamic}
          hasSelection={input.selectedIds.size > 0}
        />
      ),
    },
    {
      id: 'zoom',
      label: '表示',
      icon: (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      ),
      content: (
        <ZoomDrawer
          zoomY={settings.zoomY}
          zoomX={settings.zoomX}
          onSetZoomY={(z) => update({ zoomY: z })}
          onSetZoomX={(z) => update({ zoomX: z })}
          onReset={() => update({ zoomY: 1, zoomX: 1 })}
          layoutMode={settings.layoutMode}
          onSetLayoutMode={(m) => update({ layoutMode: m })}
          onPreview={() => setShowPreview(true)}
          pitchView={settings.pitchView} onSetPitchView={(pitchView)=>update({pitchView})}
          solfegeView={settings.solfegeView} letterView={settings.letterView} nameLang={settings.nameLang}
          onNameSettings={(patch)=>update(patch)}
          bandAlpha={settings.bandAlpha} onSetBandAlpha={(bandAlpha)=>update({bandAlpha})}
        />
      ),
    },
    {
      id: 'playback',
      label: '再生',
      icon: '▶',
      content: (
        <PlaybackDrawer
          parts={score.score.parts.map(p=>({id:p.id,name:p.name}))} partMix={settings.partMix} onPartMix={(id,patch)=>update({partMix:{...settings.partMix,[id]:{...settings.partMix[id],...patch}}})}
          tempo={score.score.tempo}
          onTempo={(tempo) => score.updateMeta({ tempo })}
          isPlaying={playback.isPlaying}
          onPlay={() => playback.toggle(score.score, settings.partMix)}
          onStop={playback.stop}
          cursorMeasureIndex={input.cursor.measureIndex}
          cursorTempo={
            tempoTimeline(score.score)[input.cursor.measureIndex] ??
            score.score.tempo
          }
          hasMeasureTempo={
            cursorMeasure?.tempo !== undefined
          }
          onSetMeasureTempo={(bpm) =>
            score.mutate((s) =>
              setMeasureTempo(s, input.cursor.measureIndex, bpm),
            )
          }
        />
      ),
    },
  ]

  // Play / undo / redo float over the staff (top-right) so they cost no row.
  const floatActions = (
    <div className="float-actions">
      <button
        className={`fa-btn play ${playback.isPlaying ? 'on' : ''}`}
        aria-label={playback.isPlaying ? '停止' : '再生'}
        title={playback.isPlaying ? '停止' : '再生'}
        onClick={() => playback.toggle(score.score, settings.partMix)}
      >
        {playback.isPlaying ? '■' : '▶'}
      </button>
      <button
        className="fa-btn"
        aria-label="元に戻す"
        title="元に戻す"
        disabled={!score.canUndo}
        onClick={score.undo}
      >
        ↩
      </button>
      <button
        className="fa-btn"
        aria-label="やり直し"
        title="やり直し"
        disabled={!score.canRedo}
        onClick={score.redo}
      >
        ↪
      </button>
    </div>
  )

  return (
    <div className="app">
      {!zen && (
        <TopBar
          saveLabel={score.saveInfo.error?'保存失敗':score.saveInfo.at?`保存済み ${new Date(score.saveInfo.at).toLocaleTimeString()}`:'未保存'}
          fileName={currentFileName}
          onRename={(fileName) => library.renameFile(library.currentId, fileName)}
          theme={settings.theme}
          onToggleTheme={() =>
            update({ theme: settings.theme === 'light' ? 'dark' : 'light' })
          }
          musicFont={settings.musicFont}
          onSetFont={(f) => update({ musicFont: f })}
          onNewScore={() => {
            library.createFile()
            input.setCursor({
              partIndex: 0,
              measureIndex: 0,
              voiceIndex: 0,
              elementIndex: 0,
            })
          }}
          onExportWav={() => exportAudio('wav')}
          onExportMp3={() => exportAudio('mp3')}
          audioBusy={rendering}
          onOpenFiles={() => setShowFiles(true)}
          onOpenManager={() => setShowManager(true)}
          onOpenAutosave={() => setShowAutosave(true)}
        />
      )}

      <StaffArea
        score={displayScore}
        bandAlpha={settings.bandAlpha}
        hiddenParts={settings.hiddenParts}
        overflowWhole={overflowWhole}
        swipeEdit={swipeEdit}
        swipeInfo={swipeInfo}
        onSwipePitch={onSwipePitch}
        onSwipeDuration={onSwipeDuration}
        onNoteTap={onNoteTap}
        onSwipeEnd={endSwipeInfo}
        zoomY={settings.zoomY}
        zoomX={settings.zoomX}
        layoutMode={settings.layoutMode}
        dark={settings.theme === 'dark'}
        onZoomY={(z) => update({ zoomY: z })}
        cursor={input.cursor}
        preview={pastePending ? (input.clipboard?.[0]?.[0] ?? null) : input.method === 'picker' ? previewNote : null}
        previewOverflow={pastePending ? false : previewOverflow}
        onCellClick={handleCellClick}
        onPartClick={jumpToPart}
        selectMode={input.mode === 'select'}
        onSelectRect={handleSelectRect}
        eraser={input.mode === 'eraser'}
        selectedIds={input.selectedIds}
        anchorId={input.selectionRange?.focus ? null : score.score.parts[input.selectionRange?.anchor.partIndex ?? -1]?.measures[input.selectionRange?.anchor.measureIndex ?? -1]?.voices[input.selectionRange?.anchor.voiceIndex ?? -1]?.[input.selectionRange?.anchor.elementIndex ?? -1]?.id ?? null}
        selMethod={input.selMethod} onSelMethod={input.setSelMethod}
        onSetSelection={(t, value) => {
          const id = score.score.parts[t.partIndex]?.measures[t.measureIndex]?.voices[t.voiceIndex]?.[t.elementIndex]?.id
          if (!id) return
          input.setSelectedIds(prev => { const next = new Set(prev); if (value) next.add(id); else next.delete(id); return next })
        }}
        selGranularity={input.selGranularity} onSelGranularity={g=>{input.setSelGranularity(g);if(input.selectionRange)input.setSelectedIds(rangeSelectionIds(score.score,input.selectionRange,g))}}
        playMeasure={playback.playMeasure}
        fontToken={activeFont}
      >
        {!zen && <>
          {input.selectedIds.size > 0 && <div className="selection-action-bar" aria-label="選択した音の操作">
            <button onClick={copySelection}>コピー</button>
            <button onClick={cutSelection}>切り取り</button>
            <button onClick={duplicateSelection}>複製</button>
            <button onClick={deleteSelection}>削除</button>
            <button title="半音下げる" onClick={()=>transposeTargets(-1)}>♭</button><button title="半音上げる" onClick={()=>transposeTargets(1)}>♯</button>
            <button onClick={()=>setMovePartPicker(v=>!v)}>別パートへ移す</button>
            {movePartPicker && <select aria-label="移動先パート" value="" onChange={e=>moveSelectionToPart(Number(e.target.value))}>
              <option value="" disabled>移動先を選ぶ</option>{score.score.parts.map((p,i)=><option key={p.id} value={i} disabled={selected.every(x=>x.partIndex===i)}>{p.name}</option>)}
            </select>}
            {input.clipboard?.length ? <button onClick={pasteClipboard}>貼り付け</button> : null}
            <button onClick={clearSelection}>解除</button>
          </div>}
          {pastePending && <div className="paste-hint"><span>貼り付け先を選んでください</span><button onClick={()=>setPastePending(false)}>キャンセル</button></div>}
          {floatActions}
        </>}
      </StaffArea>

      {!zen && (
      <>
      <DrawerRail drawers={drawers} />

      <CursorBar
        measureIndex={input.cursor.measureIndex}
        measureCount={
          score.score.parts[input.cursor.partIndex]?.measures.length ??
          measureCount
        }
        elementIndex={input.cursor.elementIndex}
        elementCount={
          cursorMeasure?.voices[input.cursor.voiceIndex]?.length ?? 0
        }
        onStep={moveStep}
        onMeasure={moveMeasure}
        swipeEdit={swipeEdit}
        onToggleSwipe={()=>{setSwipeEdit(v=>{const next=!v;if(next)input.setMode('normal');return next})}}
      />

      <InputArea
        method={input.method}
        onSwitchMethod={switchMethod}
        picker={input.picker}
        patch={input.patchPicker}
        onCommitNote={commitNote}
        onCommitRest={commitRest}
        onCommitMidi={commitMidi}
        onCommitDelete={commitDelete}
        concert={inputConcert}
        letterShift={letterShift}
        letterPreferFlat={letterPreferFlat}
        nameLang={settings.nameLang}
        onPreviewTone={(midi) => { const part=score.score.parts[input.cursor.partIndex]; if(part) playPartTone(part,midi) }}
        partTranspose={
          score.score.parts[input.cursor.partIndex]?.transpose ?? 0
        }
      />
      </>
      )}

      <button
        className="zen-toggle"
        aria-label={zen ? 'UIを表示' : '楽譜だけ表示'}
        title={zen ? 'UIを表示' : '楽譜だけ表示'}
        onClick={() => setZen((z) => !z)}
      >
        {zen ? '⤢' : '⤡'}
      </button>

      {showPreview && (
        <PrintPreview
          score={displayScore}
          fileName={`${safeName()}.pdf`}
          onClose={() => setShowPreview(false)}
        />
      )}

      {showManager && (
        <ScoreManager
          parts={score.score.parts}
          onClose={() => setShowManager(false)}
          onAdd={handleAddPart}
          onRemove={handleRemovePart}
          onMove={handleMovePart}
          onUpdate={(i, patch) => score.updatePartMeta(i, patch)}
          hiddenParts={settings.hiddenParts}
          onTogglePartVisible={(id)=>{
            const partIndex = score.score.parts.findIndex((part) => part.id === id)
            const hiding = !settings.hiddenParts[id]
            const nextHidden = { ...settings.hiddenParts, [id]: hiding }
            if (hiding && !score.score.parts.some((part) => !nextHidden[part.id])) return
            if (hiding && input.cursor.partIndex === partIndex) {
              let found = -1
              for (let i = partIndex + 1; i < score.score.parts.length; i++) if (!nextHidden[score.score.parts[i].id]) { found = i; break }
              if (found < 0) for (let i = partIndex - 1; i >= 0; i--) if (!nextHidden[score.score.parts[i].id]) { found = i; break }
              if (found >= 0) input.setCursor({ partIndex: found, voiceIndex: 0, elementIndex: 0, measureIndex: 0 })
            }
            update({ hiddenParts: nextHidden })
          }}
        />
      )}
      {showFiles && <FileManager library={library} currentId={library.currentId} onOpenFile={(id) => { library.setCurrent(id); input.setCursor({partIndex:0,measureIndex:0,voiceIndex:0,elementIndex:0}) }} onImportXMLFile={importXML} onImportMidiFile={importMidiFile} onExportXML={exportXML} onExportMIDI={exportMidi} onExportPDF={exportPdf} onClose={() => setShowFiles(false)} />}
      {showAutosave && <AutosavePanel snapshots={score.snapshots} onSnapshot={score.addSnapshot} onRestore={score.restoreSnapshot} onDeleteSnapshot={score.deleteSnapshot} intervalMin={settings.snapshotIntervalMin} onSetIntervalMin={(min) => update({ snapshotIntervalMin: min })} fileName={currentFileName} onClose={() => setShowAutosave(false)} />}
      {toast && (
        <button
          className="toast"
          type="button"
          role="alert"
          onClick={() => setToast(null)}
        >
          {toast}
        </button>
      )}
    </div>
  )
}
