import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Duration, NoteElement, NoteValue, Step } from '../types/score'
import type {
  Cursor,
  EditMode,
  InputMethod,
  SelMethod, SelGranularity, SelectionRange,
} from '../types/editor'
import { makeNote, makePitch, makeRest } from '../model/score'

export interface PickerState {
  step: Step
  octave: number
  value: NoteValue
  dots: number
  sharp: boolean
  flat: boolean
  /** Force a natural (♮); when all of sharp/flat/natural are false the pitch
   *  follows the current key signature. */
  natural: boolean
  /** Tuplet "actual" count: 0 = none, 3 = triplet, 5 = quintuplet, ... */
  tuplet: number
}

const INITIAL_PICKER: PickerState = {
  step: 'C',
  octave: 4,
  value: 4,
  dots: 0,
  sharp: false,
  flat: false,
  natural: false,
  tuplet: 0,
}
const PICKER_KEY = 'namacomp_picker_v1'
function loadPicker(): Pick<PickerState, 'value' | 'dots' | 'tuplet'> {
  try {
    const parsed = JSON.parse(localStorage.getItem(PICKER_KEY) ?? 'null')
    if (parsed && [1, 2, 4, 8, 16, 32, 64].includes(parsed.value)) return {
      value: parsed.value, dots: [0, 1, 2].includes(parsed.dots) ? parsed.dots : 0,
      tuplet: Number.isFinite(parsed.tuplet) && parsed.tuplet >= 0 ? parsed.tuplet : 0,
    }
  } catch { /* unavailable storage or malformed value */ }
  return { value: INITIAL_PICKER.value, dots: INITIAL_PICKER.dots, tuplet: INITIAL_PICKER.tuplet }
}

const INITIAL_CURSOR: Cursor = {
  partIndex: 0,
  measureIndex: 0,
  voiceIndex: 0,
  elementIndex: 0,
}

/** Map a tuplet "actual" count to a {actual, normal} ratio (normal = pow2 below). */
export function tupletRatio(actual: number): { actual: number; normal: number } {
  let normal = 1
  while (normal * 2 < actual) normal *= 2
  return { actual, normal }
}

export function useInputState(initialMethod: InputMethod) {
  const [method, setMethod] = useState<InputMethod>(initialMethod)
  const [picker, setPicker] = useState<PickerState>(() => ({ ...INITIAL_PICKER, ...loadPicker() }))
  useEffect(() => {
    try { localStorage.setItem(PICKER_KEY, JSON.stringify({ value: picker.value, dots: picker.dots, tuplet: picker.tuplet })) }
    catch { /* storage may be unavailable */ }
  }, [picker.value, picker.dots, picker.tuplet])
  const [cursor, setCursor] = useState<Cursor>(INITIAL_CURSOR)
  const [mode, setMode] = useState<EditMode>('normal')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [selectionRange, setSelectionRange] = useState<SelectionRange | null>(null)
  const [selMethod, setSelMethod] = useState<SelMethod>('range')
  const [selGranularity, setSelGranularity] = useState<SelGranularity>('note')
  // Clipboard keeps source measure boundaries (one array per copied measure).
  const [clipboard, setClipboard] = useState<NoteElement[][] | null>(null)

  const patchPicker = useCallback((patch: Partial<PickerState>) => {
    setPicker((prev) => ({ ...prev, ...patch }))
  }, [])

  const alter = picker.sharp ? 1 : picker.flat ? -1 : 0

  // Current duration from the picker (value + dots + optional tuplet).
  const buildDuration = useCallback((): Duration => {
    const d: Duration = { value: picker.value, dots: picker.dots }
    if (picker.tuplet > 0) d.tuplet = tupletRatio(picker.tuplet)
    return d
  }, [picker.value, picker.dots, picker.tuplet])

  // Stable-identity preview note (id is constant so renderer effects don't
  // thrash). Not inserted into the score; display only.
  const previewNote = useMemo<NoteElement>(
    () => ({
      id: 'preview',
      kind: 'note',
      pitches: [makePitch(picker.step, picker.octave, alter)],
      duration: buildDuration(),
    }),
    [picker.step, picker.octave, alter, buildDuration],
  )

  const buildNote = useCallback(
    (): NoteElement =>
      makeNote([makePitch(picker.step, picker.octave, alter)], buildDuration()),
    [picker.step, picker.octave, alter, buildDuration],
  )

  const buildRest = useCallback(
    (): NoteElement => makeRest(buildDuration()),
    [buildDuration],
  )

  return {
    method,
    setMethod,
    picker,
    patchPicker,
    cursor,
    setCursor,
    mode,
    setMode,
    selectedIds,
    setSelectedIds,
    selectionRange,
    setSelectionRange,
    selMethod,
    setSelMethod,
    selGranularity,
    setSelGranularity,
    clipboard,
    setClipboard,
    previewNote,
    buildNote,
    buildRest,
    buildDuration,
  }
}
