import { useCallback, useState } from 'react'
import type { Score } from '../types/score'
import { createDefaultScore, migrateScore } from '../model/score'

export interface LibraryFolder { id: string; name: string }
export interface LibraryFile { id: string; name: string; folderId: string | null; updatedAt: number }
export interface LibraryIndex { folders: LibraryFolder[]; files: LibraryFile[]; currentId: string }
const INDEX_KEY = 'namacomp_library_v1'
const bodyKey = (id: string) => `namacomp_file_${id}`
const snapsKey = (id: string) => `namacomp_snaps_${id}`
const makeId = () => 'f' + Math.random().toString(36).slice(2)

function readBody(id: string): Score | null {
  try { const raw = localStorage.getItem(bodyKey(id)); return raw ? migrateScore(JSON.parse(raw) as Score) : null } catch { return null }
}
export function readScoreMeta(id: string): { parts: number; measures: number } {
  const score = readBody(id)
  return score ? { parts: score.parts?.length ?? 0, measures: Math.max(0, ...score.parts.map(p => p.measures?.length ?? 0)) } : { parts: 0, measures: 0 }
}
function initialIndex(): LibraryIndex {
  try {
    const raw = localStorage.getItem(INDEX_KEY)
    if (raw) { const parsed = JSON.parse(raw) as LibraryIndex; if (parsed.files?.length && parsed.files.some(f => f.id === parsed.currentId)) return parsed }
  } catch { /* migrate below */ }
  let score = createDefaultScore()
  try { const raw = localStorage.getItem('namacomp_score_v1'); if (raw) score = migrateScore(JSON.parse(raw) as Score) } catch { /* use default */ }
  const id = makeId(), name = score.title || score.fileName || '無題のスコア'
  localStorage.setItem(bodyKey(id), JSON.stringify(score))
  try { localStorage.setItem(snapsKey(id), localStorage.getItem('namacomp_snapshots_v1') || '[]') } catch { localStorage.setItem(snapsKey(id), '[]') }
  const index = { folders: [], files: [{ id, name, folderId: null, updatedAt: Date.now() }], currentId: id }
  localStorage.setItem(INDEX_KEY, JSON.stringify(index)); return index
}
export function useLibrary() {
  const [index, setIndex] = useState<LibraryIndex>(initialIndex)
  const persist = useCallback((next: LibraryIndex) => { setIndex(next); try { localStorage.setItem(INDEX_KEY, JSON.stringify(next)) } catch { /* storage unavailable */ } }, [])
  const createFile = useCallback((name?: string, folderId: string | null = null, score?: Score) => {
    const id = makeId(), base = (name || '無題のスコア').trim() || '無題のスコア'
    let finalName = base, n = 2
    while (index.files.some(f => f.name === finalName)) finalName = `${base} ${n++}`
    const now = Date.now(); localStorage.setItem(bodyKey(id), JSON.stringify(score ?? createDefaultScore())); localStorage.setItem(snapsKey(id), '[]')
    persist({ ...index, files: [{ id, name: finalName, folderId, updatedAt: now }, ...index.files], currentId: id }); return id
  }, [index, persist])
  const renameFile = useCallback((id: string, name: string) => persist({ ...index, files: index.files.map(f => f.id === id ? { ...f, name: name.trim() || f.name } : f) }), [index, persist])
  const moveFile = useCallback((id: string, folderId: string | null) => persist({ ...index, files: index.files.map(f => f.id === id ? { ...f, folderId } : f) }), [index, persist])
  const duplicateFile = useCallback((id: string) => { const source = index.files.find(f => f.id === id); if (!source) return ''; const copyId = makeId(); try { localStorage.setItem(bodyKey(copyId), localStorage.getItem(bodyKey(id)) || JSON.stringify(createDefaultScore())); localStorage.setItem(snapsKey(copyId), localStorage.getItem(snapsKey(id)) || '[]') } catch {} const at = index.files.indexOf(source); const files = [...index.files]; files.splice(at + 1, 0, { ...source, id: copyId, name: `${source.name} のコピー`, updatedAt: Date.now() }); persist({ ...index, files }); return copyId }, [index, persist])
  const createBlank = useCallback(() => createFile(), [createFile])
  const deleteFile = useCallback((id: string) => { try { localStorage.removeItem(bodyKey(id)); localStorage.removeItem(snapsKey(id)) } catch {} const files = index.files.filter(f => f.id !== id); if (index.currentId === id) { if (!files.length) { const nextId = makeId(), score = createDefaultScore(); localStorage.setItem(bodyKey(nextId), JSON.stringify(score)); localStorage.setItem(snapsKey(nextId), '[]'); files.push({ id: nextId, name: '無題のスコア', folderId: null, updatedAt: Date.now() }); persist({ ...index, files, currentId: nextId }); return } const latest = [...files].sort((a,b) => b.updatedAt-a.updatedAt)[0]; persist({ ...index, files, currentId: latest.id }); return } persist({ ...index, files }) }, [index, persist])
  const setCurrent = useCallback((id: string) => { if (index.files.some(f => f.id === id)) persist({ ...index, currentId: id }) }, [index, persist])
  const touch = useCallback((id: string, at: number) => persist({ ...index, files: index.files.map(f => f.id === id ? { ...f, updatedAt: at } : f) }), [index, persist])
  const addFolder = useCallback((name: string) => { const id = makeId(); persist({ ...index, folders: [...index.folders, { id, name }] }); return id }, [index, persist])
  const renameFolder = useCallback((id: string, name: string) => persist({ ...index, folders: index.folders.map(f => f.id === id ? { ...f, name: name.trim() || f.name } : f) }), [index, persist])
  const deleteFolder = useCallback((id: string) => persist({ ...index, folders: index.folders.filter(f => f.id !== id), files: index.files.map(f => f.folderId === id ? { ...f, folderId: null } : f) }), [index, persist])
  return { ...index, index, createFile, renameFile, moveFile, duplicateFile, deleteFile, setCurrent, touch, addFolder, renameFolder, deleteFolder }
}
