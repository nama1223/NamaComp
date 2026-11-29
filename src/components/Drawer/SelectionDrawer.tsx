import type { EditMode } from '../../types/editor'
import { useState } from 'react'

interface SelectionDrawerProps {
  mode: EditMode
  onToggleSelect: () => void
  hasSelection: boolean
  hasClipboard: boolean
  onCopy: () => void
  onCut: () => void
  onPaste: () => void
  onClearSelection: () => void
  onPasteRepeated:(n:number)=>void
}

export function SelectionDrawer({
  mode,
  onToggleSelect,
  hasSelection,
  hasClipboard,
  onCopy,
  onCut,
  onPaste,
  onClearSelection,
  onPasteRepeated,
}: SelectionDrawerProps) {
  const [repeatCount,setRepeatCount]=useState(4)
  return (
    <div className="drawer-content">
      <button
        className={mode === 'select' ? 'active' : ''}
        onClick={onToggleSelect}
      >
        選択モード{mode === 'select' ? '：ON' : ''}
      </button>
      <button disabled={!hasSelection} onClick={onCopy}>
        コピー
      </button>
      <button disabled={!hasSelection} onClick={onCut}>
        切り取り
      </button>
      <button disabled={!hasClipboard} onClick={onPaste}>
        貼り付け
      </button>
      <div className="sym-group"><span className="sym-label">展開ペースト</span><div className="sym-row"><button onClick={()=>setRepeatCount(n=>Math.max(2,n-1))}>－</button><input className="num-input" type="number" min={2} max={16} value={repeatCount} onChange={e=>setRepeatCount(Math.max(2,Math.min(16,Number(e.target.value)||2)))}/><button onClick={()=>setRepeatCount(n=>Math.min(16,n+1))}>＋</button><button disabled={!hasClipboard} onClick={()=>onPasteRepeated(repeatCount)}>{repeatCount}小節に展開</button></div></div>
      <button disabled={!hasSelection} onClick={onClearSelection}>
        解除
      </button>
    </div>
  )
}
