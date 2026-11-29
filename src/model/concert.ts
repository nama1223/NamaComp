import type { NoteElement, Score } from '../types/score'
import { midiToPitchSpelled, pitchToMidi, shiftFifths } from './pitch'

/** Return a written score transposed into sounding pitch for display. */
export function toConcertScore(score: Score): Score {
  const parts = score.parts.map((part) => {
    const t = part.transpose
    let effectiveKey = score.keyFifths
    const measures = part.measures.map((measure, mi) => {
      if (measure.keyFifths !== undefined) effectiveKey = measure.keyFifths
      const concertKey = shiftFifths(effectiveKey, t)
      const mapElement = (el: NoteElement): NoteElement => {
        if (el.kind !== 'note') return el
        const { accidentals: _accidentals, ...rest } = el
        void _accidentals
        return {
          ...rest,
          pitches: el.pitches.map((p) => midiToPitchSpelled(pitchToMidi(p) + t, concertKey < 0)),
        }
      }
      const next = {
        ...measure,
        ...(mi === 0 ? { keyFifths: concertKey } : {}),
        ...(mi > 0 && measure.keyFifths !== undefined ? { keyFifths: concertKey } : {}),
        voices: t === 0 ? measure.voices : measure.voices.map((voice) => voice.map(mapElement)),
      }
      return next
    })
    let clef = part.clef
    if (t <= -12 && clef === 'treble') clef = 'bass'
    else if (t >= 12 && clef === 'bass') clef = 'treble'
    return t === 0 ? { ...part, measures } : { ...part, clef, transpose: 0, measures }
  })
  const firstTranspose = score.parts[0]?.transpose ?? 0
  return { ...score, keyFifths: shiftFifths(score.keyFifths, firstTranspose), parts }
}
