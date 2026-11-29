import { useCallback, useEffect, useState } from 'react'
import type { InputMethod } from '../types/editor'
import type { NameLang } from '../model/pitch'
import type { MusicFontName } from '../render/fonts'

export type ThemeName = 'light' | 'dark'

export interface Settings {
  theme: ThemeName
  inputMethod: InputMethod
  musicFont: MusicFontName
  /** Vertical scale (uniform note/staff size). */
  zoomY: number
  /** Horizontal spread (note spacing); glyphs are not stretched. */
  zoomX: number
  /** Staff layout: 'wrap' = systems wrap to width; 'scroll' = one long row. */
  layoutMode: 'wrap' | 'scroll'
  pitchView: 'written' | 'concert'
  solfegeView: 'written' | 'concert'
  letterView: 'written' | 'concert'
  nameLang: NameLang
  bandAlpha: number
  hiddenParts: Record<string, boolean>
  partMix: Record<string, { m?: boolean; s?: boolean; v?: number }>
  snapshotIntervalMin: number
}

const KEY = 'namacomp_settings_v1'

const DEFAULTS: Settings = {
  theme: 'light',
  inputMethod: 'picker',
  musicFont: 'Bravura',
  zoomY: 1,
  zoomX: 1,
  layoutMode: 'wrap',
  pitchView: 'written',
  solfegeView: 'written',
  letterView: 'written',
  nameLang: 'en',
  bandAlpha: 0.05,
  hiddenParts: {},
  partMix: {},
  snapshotIntervalMin: 5,
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return DEFAULTS
    const saved = JSON.parse(raw) as Partial<Settings> & { zoom?: number }
    // Migrate legacy single `zoom` to zoomX/zoomY.
    if (saved.zoom !== undefined && saved.zoomY === undefined) {
      saved.zoomY = saved.zoom
      saved.zoomX = saved.zoom
    }
    return { ...DEFAULTS, ...saved }
  } catch {
    return DEFAULTS
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings))
    } catch {
      /* storage may be unavailable (private mode) */
    }
  }, [settings])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...patch }))
  }, [])

  return { settings, update }
}
