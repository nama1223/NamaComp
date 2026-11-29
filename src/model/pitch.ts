// Shared pitch math: model Pitch <-> MIDI <-> frequency.

import type { Pitch, Step } from '../types/score'

const STEP_SEMITONE: Record<Step, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
}

// Default enharmonic spelling (sharps for black keys).
const SHARP_SPELL: [Step, number][] = [
  ['C', 0],
  ['C', 1],
  ['D', 0],
  ['D', 1],
  ['E', 0],
  ['F', 0],
  ['F', 1],
  ['G', 0],
  ['G', 1],
  ['A', 0],
  ['A', 1],
  ['B', 0],
]
const FLAT_SPELL: [Step, number][] = [
  ['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0],
  ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0],
]

export function pitchToMidi(p: Pitch): number {
  return (p.octave + 1) * 12 + STEP_SEMITONE[p.step] + p.alter
}

export function midiToPitch(midi: number): Pitch {
  const pc = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  const [step, alter] = SHARP_SPELL[pc]
  return { step, octave, alter }
}

export function midiToPitchSpelled(midi: number, preferFlat: boolean): Pitch {
  const pc = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  const [step, alter] = (preferFlat ? FLAT_SPELL : SHARP_SPELL)[pc]
  return { step, octave, alter }
}

export function shiftFifths(fifths: number, semitones: number): number {
  const pc = ((((fifths * 7) % 12) + 12) % 12 + semitones % 12 + 12) % 12
  const candidates: number[] = []
  for (let f = -7; f <= 7; f++) if (((f * 7 % 12) + 12) % 12 === pc) candidates.push(f)
  return candidates.reduce((best, f) => Math.abs(f - fifths) < Math.abs(best - fifths) ? f : best, candidates[0] ?? 0)
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

// Order in which sharps / flats are added to a key signature.
const SHARP_ORDER: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const FLAT_ORDER: Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F']

/** The alteration a key signature imposes on a given letter (e.g. F in G major
 *  (+1 fifth) → +1 sharp). 0 when the letter isn't altered by the key. */
export function keyAlterForStep(fifths: number, step: Step): number {
  if (fifths > 0) return SHARP_ORDER.slice(0, Math.min(7, fifths)).includes(step) ? 1 : 0
  if (fifths < 0) return FLAT_ORDER.slice(0, Math.min(7, -fifths)).includes(step) ? -1 : 0
  return 0
}
