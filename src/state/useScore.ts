import { useCallback, useEffect, useMemo, useState } from 'react'
import type { NoteElement, Score } from '../types/score'
import type { Cursor } from '../types/editor'
import type { Part } from '../types/score'
import {
  addVoice,
  appendMeasure,
  appendMeasures,
  createDefaultScore,
  deleteElement,
  deleteMeasure,
  insertElement,
  insertMeasureAfter,
  migrateScore,
  removeVoice,
  setScoreMeta,
  updatePart,
} from '../model/score'

function load(fileId: string): Score {
  try {
    const raw = localStorage.getItem(`namacomp_file_${fileId}`)
    if (raw) return migrateScore(JSON.parse(raw) as Score)
  } catch {
    /* fall through to a fresh score */
  }
  return createDefaultScore()
}

const HISTORY_LIMIT = 100

interface History {
  past: Score[]
  present: Score
  future: Score[]
}

export function useScore(fileId: string, snapshotIntervalMin: number) {
  const [activeId, setActiveId] = useState(fileId)
  const [saveInfo,setSaveInfo]=useState<{at:number|null;error:boolean}>({at:null,error:false})
  const [snapshots,setSnapshots]=useState<{at:number;score:Score}[]>(()=>{try{return JSON.parse(localStorage.getItem(`namacomp_snaps_${fileId}`)||'[]')}catch{return []}})
  // Single atomic history object so multiple commits in one event handler
  // compose correctly (functional updates run in order).
  const [hist, setHist] = useState<History>(() => ({
    past: [],
    present: load(fileId),
    future: [],
  }))
  const present = hist.present

  useEffect(() => {
    try {
      localStorage.setItem(`namacomp_file_${activeId}`, JSON.stringify(present))
      setSaveInfo({at:Date.now(),error:false})
    } catch {
      setSaveInfo((v)=>({...v,error:true}))
    }
  }, [present, activeId])

  useEffect(() => {
    if (fileId === activeId) return
    let next: {at:number;score:Score}[] = []
    try { next = JSON.parse(localStorage.getItem(`namacomp_snaps_${fileId}`) || '[]') } catch { next = [] }
    setActiveId(fileId)
    setHist({ past: [], present: load(fileId), future: [] })
    setSnapshots(next)
    setSaveInfo({ at: null, error: false })
  }, [fileId, activeId])

  useEffect(()=>{try{localStorage.setItem(`namacomp_snaps_${activeId}`,JSON.stringify(snapshots))}catch{}},[snapshots, activeId])
  useEffect(()=>{const latest=snapshots[0];if((!latest||Date.now()-latest.at>=Math.max(1,snapshotIntervalMin)*60000)&&JSON.stringify(latest?.score)!==JSON.stringify(present))setSnapshots(v=>[{at:Date.now(),score:present},...v].slice(0,12))},[present,snapshotIntervalMin])
  const addSnapshot=useCallback(()=>setSnapshots(v=>[{at:Date.now(),score:present},...v].slice(0,12)),[present])
  const deleteSnapshot=useCallback((i:number)=>setSnapshots(v=>v.filter((_,j)=>j!==i)),[])

  const commit = useCallback((updater: (s: Score) => Score) => {
    setHist((h) => {
      const next = updater(h.present)
      if (next === h.present) return h
      const past = [...h.past, h.present]
      return {
        past: past.length > HISTORY_LIMIT ? past.slice(-HISTORY_LIMIT) : past,
        present: next,
        future: [],
      }
    })
  }, [])

  const undo = useCallback(() => {
    setHist((h) => {
      if (h.past.length === 0) return h
      const prev = h.past[h.past.length - 1]
      return {
        past: h.past.slice(0, -1),
        present: prev,
        future: [h.present, ...h.future],
      }
    })
  }, [])

  const redo = useCallback(() => {
    setHist((h) => {
      if (h.future.length === 0) return h
      const next = h.future[0]
      return {
        past: [...h.past, h.present],
        present: next,
        future: h.future.slice(1),
      }
    })
  }, [])

  const setScore = useCallback((s: Score) => {
    setHist((h) => ({
      past: [...h.past, h.present].slice(-HISTORY_LIMIT),
      present: s,
      future: [],
    }))
  }, [])
  const restoreSnapshot=useCallback((i:number)=>{if(snapshots[i])setScore(snapshots[i].score)},[snapshots,setScore])

  const insertAt = useCallback(
    (cursor: Cursor, element: NoteElement) => {
      commit((s) =>
        insertElement(
          s,
          cursor.partIndex,
          cursor.measureIndex,
          cursor.voiceIndex,
          cursor.elementIndex,
          element,
        ),
      )
    },
    [commit],
  )

  /** Insert, and when `full` and the cursor is in the last measure, also append
   *  a fresh measure — all in one undoable commit (auto measure advance). */
  const insertAtAutoExpand = useCallback(
    (cursor: Cursor, element: NoteElement, full: boolean) => {
      commit((s) => {
        let next = insertElement(
          s,
          cursor.partIndex,
          cursor.measureIndex,
          cursor.voiceIndex,
          cursor.elementIndex,
          element,
        )
        const count = Math.max(0, ...next.parts.map((p) => p.measures.length))
        if (full && cursor.measureIndex >= count - 1) {
          next = appendMeasure(next)
        }
        return next
      })
    },
    [commit],
  )

  const removeAt = useCallback(
    (cursor: Cursor) => {
      commit((s) =>
        deleteElement(
          s,
          cursor.partIndex,
          cursor.measureIndex,
          cursor.voiceIndex,
          cursor.elementIndex,
        ),
      )
    },
    [commit],
  )

  const addVoiceAt = useCallback(
    (partIndex: number, measureIndex: number) =>
      commit((s) => addVoice(s, partIndex, measureIndex)),
    [commit],
  )

  const removeVoiceAt = useCallback(
    (partIndex: number, measureIndex: number, voiceIndex: number) =>
      commit((s) => removeVoice(s, partIndex, measureIndex, voiceIndex)),
    [commit],
  )

  const addMeasure = useCallback(() => commit((s) => appendMeasure(s)), [commit])

  const addMeasures = useCallback(
    (n: number) => commit((s) => appendMeasures(s, n)),
    [commit],
  )

  const insertMeasure = useCallback(
    (measureIndex: number) =>
      commit((s) => insertMeasureAfter(s, measureIndex)),
    [commit],
  )

  const removeMeasure = useCallback(
    (measureIndex: number) => commit((s) => deleteMeasure(s, measureIndex)),
    [commit],
  )

  const updateMeta = useCallback(
    (patch: Partial<Score>) => commit((s) => setScoreMeta(s, patch)),
    [commit],
  )

  const updatePartMeta = useCallback(
    (partIndex: number, patch: Partial<Part>) =>
      commit((s) => updatePart(s, partIndex, patch)),
    [commit],
  )

  // Generic escape hatch for callers that need a custom transform (e.g. the
  // score manager and mid-piece clef/key edits).
  const mutate = useCallback(
    (updater: (s: Score) => Score) => commit(updater),
    [commit],
  )

  const resetScore = useCallback(() => {
    setHist({ past: [], present: createDefaultScore(), future: [] })
  }, [])

  return useMemo(
    () => ({
      score: present,
      saveInfo,snapshots,addSnapshot,restoreSnapshot,deleteSnapshot,
      setScore,
      insertAt,
      insertAtAutoExpand,
      removeAt,
      addVoiceAt,
      removeVoiceAt,
      addMeasure,
      addMeasures,
      insertMeasure,
      removeMeasure,
      updateMeta,
      updatePartMeta,
      mutate,
      undo,
      redo,
      canUndo: hist.past.length > 0,
      canRedo: hist.future.length > 0,
      resetScore,
    }),
    [
      present,
      saveInfo,snapshots,addSnapshot,restoreSnapshot,deleteSnapshot,
      setScore,
      insertAt,
      insertAtAutoExpand,
      removeAt,
      addVoiceAt,
      removeVoiceAt,
      addMeasure,
      addMeasures,
      insertMeasure,
      removeMeasure,
      updateMeta,
      updatePartMeta,
      mutate,
      undo,
      redo,
      hist.past.length,
      hist.future.length,
      resetScore,
    ],
  )
}
