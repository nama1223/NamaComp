import { useState } from 'react'
import { URA_TITLE } from '../assets/uraTitle'
import type { ThemeName } from '../state/useSettings'
import type { MusicFontName } from '../render/fonts'

interface TopBarProps {
  fileName: string
  onRename: (name: string) => void
  theme: ThemeName
  onToggleTheme: () => void
  musicFont: MusicFontName
  onSetFont: (f: MusicFontName) => void
  onNewScore: () => void
  onExportWav: () => void
  onExportMp3: () => void
  audioBusy: boolean
  onOpenFiles: () => void
  onOpenManager: () => void
  onOpenAutosave: () => void
  saveLabel:string
}

const FONTS: MusicFontName[] = ['Bravura', 'Leland', 'Petaluma']

export function TopBar({
  fileName,
  onRename,
  theme,
  onToggleTheme,
  musicFont,
  onSetFont,
  onNewScore,
  onExportWav,
  onExportMp3,
  audioBusy,
  onOpenFiles,
  onOpenManager,
  onOpenAutosave,
  saveLabel,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(fileName)

  function closeMenu() {
    setMenuOpen(false)
  }

  function commitRename() {
    const name = draft.trim() || fileName
    onRename(name)
    setEditing(false)
  }

  return (
    <header className="topbar">
      <img className="ura-title" src={URA_TITLE} alt="" aria-hidden="true" />
      <button
        className="icon-btn"
        aria-label="メニュー"
        onClick={() => setMenuOpen((v) => !v)}
      >
        ☰
      </button>

      <div className="topbar-title">
        <span className="app-name">NamaComp:</span>
        {editing ? (
          <input
            className="filename-input"
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename()
              if (e.key === 'Escape') {
                setDraft(fileName)
                setEditing(false)
              }
            }}
          />
        ) : (
          <button
            className="filename"
            onClick={() => {
              setDraft(fileName)
              setEditing(true)
            }}
          >
            {fileName}
          </button>
        )}
      </div>
      <span className="save-state">{saveLabel}</span>

      {menuOpen && (
        <>
          <div className="menu-backdrop" onClick={closeMenu} />
          <nav className="menu">
            <>
              <>
                <button
                  onClick={() => {
                    onNewScore()
                    closeMenu()
                  }}
                >
                  新規スコア
                </button>
                <button onClick={() => { onOpenFiles(); closeMenu() }}>ファイル</button>
                <button
                  onClick={() => {
                    onOpenManager()
                    closeMenu()
                  }}
                >
                  楽譜マネージャー（編成）
                </button>
                <button onClick={() => { onOpenAutosave(); closeMenu() }}>自動保存</button>
                <button disabled={audioBusy} onClick={() => { onExportWav(); closeMenu() }}>WAV{audioBusy ? '…' : ''}</button>
                <button disabled={audioBusy} onClick={() => { onExportMp3(); closeMenu() }}>mp3{audioBusy ? '…' : ''}</button>
                <button onClick={onToggleTheme}>
                  テーマ: {theme === 'light' ? 'ライト' : 'ダーク'}
                </button>
                <div className="menu-group">
                  <span className="menu-label">音符フォント</span>
                  {FONTS.map((f) => (
                    <button
                      key={f}
                      className={f === musicFont ? 'active' : ''}
                      onClick={() => onSetFont(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </>
            </>
          </nav>
        </>
      )}
    </header>
  )
}
