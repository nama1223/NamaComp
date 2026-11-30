interface AutosavePanelProps {
  snapshots: { at: number }[]
  onSnapshot: () => void
  onRestore: (i: number) => void
  onDeleteSnapshot: (i: number) => void
  intervalMin: number
  onSetIntervalMin: (min: number) => void
  onClose: () => void
  fileName: string
}

export function AutosavePanel({ snapshots, onSnapshot, onRestore, onDeleteSnapshot, intervalMin, onSetIntervalMin, onClose, fileName }: AutosavePanelProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal manager" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="自動保存">
        <div className="modal-head"><span>自動保存</span><button className="modal-close" aria-label="閉じる" onClick={onClose}>✕</button></div>
        <p className="autosave-file-target">対象ファイル：{fileName}</p>
        <section className="snapshot-section">
          <h3>履歴スナップショット</h3>
          <label className="snapshot-interval">自動保存の間隔 <input type="number" min={1} max={120} step={1} value={intervalMin} onChange={(e) => {
            const value = Number.parseInt(e.target.value, 10)
            if (!Number.isNaN(value)) onSetIntervalMin(Math.max(1, Math.min(120, value)))
          }} /> 分</label>
          <p className="snapshot-note">スコア本体は常に自動保存されます。ここでの間隔は履歴スナップショットを自動で残す間隔です。</p>
          <button onClick={onSnapshot}>今の状態を履歴に保存</button>
          {snapshots.length ? snapshots.map((s, i) => <div className="snapshot-row" key={`${s.at}-${i}`}><time>{new Date(s.at).toLocaleString()}</time><button onClick={() => onRestore(i)}>復元</button><button onClick={() => onDeleteSnapshot(i)}>削除</button></div>) : <p className="snapshot-empty">履歴はまだありません</p>}
        </section>
      </div>
    </div>
  )
}
