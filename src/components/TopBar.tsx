import { useState } from 'react'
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
  onExportXML: () => void
  onExportMIDI: () => void
  onExportPDF: () => void
  onExportWav: () => void
  onExportMp3: () => void
  audioBusy: boolean
  onImportXML: () => void
  onImportMIDI: () => void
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
  onExportXML,
  onExportMIDI,
  onExportPDF,
  onExportWav,
  onExportMp3,
  audioBusy,
  onImportXML,
  onImportMIDI,
  onOpenManager,
  onOpenAutosave,
  saveLabel,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuView, setMenuView] = useState<'main' | 'import' | 'export'>('main')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(fileName)

  function closeMenu() {
    setMenuOpen(false)
    setMenuView('main')
  }

  function commitRename() {
    const name = draft.trim() || fileName
    onRename(name)
    setEditing(false)
  }

  return (
    <header className="topbar">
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
            {menuView === 'main' && (
              <>
                <button
                  onClick={() => {
                    onNewScore()
                    closeMenu()
                  }}
                >
                  新規スコア
                </button>
                <button
                  onClick={() => {
                    onOpenManager()
                    closeMenu()
                  }}
                >
                  楽譜マネージャー（編成）
                </button>
                <button onClick={() => { onOpenAutosave(); closeMenu() }}>自動保存</button>
                <button className="menu-sub" onClick={() => setMenuView('import')}>
                  <span>読み込み</span>
                  <span className="menu-chevron">▸</span>
                </button>
                <button className="menu-sub" onClick={() => setMenuView('export')}>
                  <span>書き出し</span>
                  <span className="menu-chevron">▸</span>
                </button>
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
            )}

            {menuView === 'import' && (
              <>
                <button className="menu-back" onClick={() => setMenuView('main')}>
                  ◀ 読み込み
                </button>
                <button
                  onClick={() => {
                    onImportXML()
                    closeMenu()
                  }}
                >
                  MusicXML
                </button>
                <button
                  onClick={() => {
                    onImportMIDI()
                    closeMenu()
                  }}
                >
                  MIDI
                </button>
              </>
            )}

            {menuView === 'export' && (
              <>
                <button className="menu-back" onClick={() => setMenuView('main')}>
                  ◀ 書き出し
                </button>
                <button
                  onClick={() => {
                    onExportXML()
                    closeMenu()
                  }}
                >
                  MusicXML
                </button>
                <button
                  onClick={() => {
                    onExportMIDI()
                    closeMenu()
                  }}
                >
                  MIDI
                </button>
                <button
                  onClick={() => {
                    onExportPDF()
                    closeMenu()
                  }}
                >
                  PDF
                </button>
                <button
                  disabled={audioBusy}
                  onClick={() => {
                    onExportWav()
                    closeMenu()
                  }}
                >
                  WAV{audioBusy ? '…' : ''}
                </button>
                <button
                  disabled={audioBusy}
                  onClick={() => {
                    onExportMp3()
                    closeMenu()
                  }}
                >
                  mp3{audioBusy ? '…' : ''}
                </button>
              </>
            )}
          </nav>
        </>
      )}
    </header>
  )
}
