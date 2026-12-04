import type { Score, NoteElement } from './score'
import { durationToWholeFraction } from '../model/duration'

// Editor-only state (not part of the saved score document).
export interface Cursor { partIndex: number; measureIndex: number; voiceIndex: number; elementIndex: number }
export type InputMethod = 'picker' | 'keyboard'
export type EditMode = 'normal' | 'eraser' | 'select'
export type SelMethod = 'range' | 'check'
export type SelGranularity = 'note' | 'measure'
export interface SelPos { partIndex: number; measureIndex: number; voiceIndex: number; elementIndex: number }
export interface SelectionRange { anchor: SelPos; focus: SelPos | null }
export interface SelectedElement { partIndex: number; measureIndex: number; voiceIndex: number; elementIndex: number; element: NoteElement }

/** IDs are the selection source of truth; range is retained to extend a tap range. */
export function rangeSelectionIds(score: Score, range: SelectionRange, granularity: SelGranularity): Set<string> {
  const a = range.anchor, b = range.focus ?? range.anchor
  const cmp = (p: SelPos, q: SelPos) => p.partIndex-q.partIndex || p.measureIndex-q.measureIndex || p.voiceIndex-q.voiceIndex || p.elementIndex-q.elementIndex
  const forward = cmp(a,b) <= 0, start = forward ? a : b, end = forward ? b : a
  const ids = new Set<string>()
  const onsetAt = (pos: SelPos) => {
    const voice = score.parts[pos.partIndex]?.measures[pos.measureIndex]?.voices[pos.voiceIndex] ?? []
    return voice.slice(0, Math.max(0, pos.elementIndex)).reduce((sum, el) => sum + durationToWholeFraction(el.duration), 0)
  }
  for (let pi=start.partIndex; pi<=end.partIndex; pi++) {
    const part=score.parts[pi]; if (!part) continue
    const from=pi===start.partIndex?start.measureIndex:0, to=end.measureIndex
    for(let mi=Math.max(0,from);mi<=Math.min(to,part.measures.length-1);mi++) {
      const measure=part.measures[mi]; if(!measure) continue
      const crossingParts=start.partIndex!==end.partIndex
      if(granularity==='measure') { for(const voice of measure.voices) for(const el of voice) ids.add(el.id); continue }
      for(let vi=0;vi<measure.voices.length;vi++) {
        const voice=measure.voices[vi]??[]
        if(!crossingParts && pi===start.partIndex && vi===start.voiceIndex && mi>=start.measureIndex && mi<=end.measureIndex) {
          const lo=mi===start.measureIndex?start.elementIndex:0, hi=mi===end.measureIndex?end.elementIndex:voice.length-1
          for(let ei=Math.max(0,lo);ei<=Math.min(hi,voice.length-1);ei++) if(voice[ei]) ids.add(voice[ei].id)
          continue
        }
        if(!crossingParts) continue
        let tick=0
        const startTick = mi===start.measureIndex ? onsetAt(start) : -Infinity
        const endTick = mi===end.measureIndex ? onsetAt(end) : Infinity
        for(const el of voice) {
          if(tick>=startTick-1e-9 && tick<=endTick+1e-9) ids.add(el.id)
          tick+=durationToWholeFraction(el.duration)
        }
      }
    }
  }
  return ids
}

export function selectedElements(score: Score, ids: ReadonlySet<string>): SelectedElement[] {
  const out: SelectedElement[]=[]
  score.parts.forEach((part,partIndex)=>part.measures.forEach((measure,measureIndex)=>measure.voices.forEach((voice,voiceIndex)=>voice.forEach((element,elementIndex)=>{if(ids.has(element.id))out.push({partIndex,measureIndex,voiceIndex,elementIndex,element})}))))
  return out
}
