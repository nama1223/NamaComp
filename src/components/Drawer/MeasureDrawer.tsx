import { useEffect, useRef, useState } from 'react'

interface MeasureDrawerProps {
  measureCount: number
  cursorMeasureIndex: number
  onAppendMany: (n: number) => void
  onInsertAfter: () => void
  onDelete: () => void
  currentMark?:string; onAutoMark:()=>void; onSetCustomMark:(text:string)=>void; onDeleteMark:()=>void
  onSetRepeat:(r:1|2|undefined)=>void; canRepeat1:boolean; canRepeat2:boolean; currentRepeat?:1|2
}

const MIN_N = 1
const MAX_N = 64
const clampN = (n: number) => Math.max(MIN_N, Math.min(MAX_N, Math.round(n)))

export function MeasureDrawer({
  measureCount,
  cursorMeasureIndex,
  onAppendMany,
  onInsertAfter,
  onDelete,
  currentMark,onAutoMark,onSetCustomMark,onDeleteMark,onSetRepeat,canRepeat1,canRepeat2,currentRepeat,
}: MeasureDrawerProps) {
  const [customMark,setCustomMark]=useState('')
  const [count, setCount] = useState(4)
  const countRef = useRef(count)
  countRef.current = count
  const stepperRef = useRef<HTMLDivElement>(null)

  // Mouse wheel + vertical swipe to adjust the count.
  useEffect(() => {
    const el = stepperRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setCount((c) => clampN(c + (e.deltaY < 0 ? 1 : -1)))
    }
    let startY = 0
    const onTouchStart = (e: TouchEvent) => {
      startY = e.touches[0].clientY
    }
    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault()
      const dy = startY - e.touches[0].clientY
      if (Math.abs(dy) >= 22) {
        setCount((c) => clampN(c + (dy > 0 ? 1 : -1)))
        startY = e.touches[0].clientY
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
    }
  }, [])

  return (
    <div className="drawer-content symbols">
      <div className="sym-group">
        <span className="sym-label">リハーサルマーク（{cursorMeasureIndex+1}小節目）{currentMark?`：${currentMark}`:''}</span><div className="sym-row"><button onClick={onAutoMark}>自動（次の文字）で追加</button><input className="num-input mark-input" maxLength={8} value={customMark} onChange={e=>setCustomMark(e.target.value)} aria-label="リハーサルマーク"/><button disabled={!customMark.trim()} onClick={()=>{onSetCustomMark(customMark.trim());setCustomMark('')}}>追加</button><button className="danger" disabled={!currentMark} onClick={onDeleteMark}>削除</button></div>
      </div>
      <div className="sym-group"><span className="sym-label">繰り返し記号（カーソル小節に設定）</span><div className="sym-row"><button className={currentRepeat===1?'active':''} disabled={!canRepeat1} onClick={()=>onSetRepeat(1)}>% 前小節を繰り返す</button><button className={currentRepeat===2?'active':''} disabled={!canRepeat2} onClick={()=>onSetRepeat(2)}>%% 2小節繰り返す</button><button className="danger" disabled={!currentRepeat} onClick={()=>onSetRepeat(undefined)}>解除</button></div></div>
      <div className="sym-group">
        <span className="sym-label">小節を追加（現在 {measureCount}小節）</span>
        <div className="sym-row" ref={stepperRef}>
          <button onClick={() => setCount((c) => clampN(c - 1))}>－</button>
          <input
            className="num-input"
            type="number"
            min={MIN_N}
            max={MAX_N}
            value={count}
            aria-label="追加する小節数"
            onChange={(e) => setCount(clampN(Number(e.target.value) || MIN_N))}
          />
          <button onClick={() => setCount((c) => clampN(c + 1))}>＋</button>
          <button className="num-add" onClick={() => onAppendMany(count)}>
            末尾に{count}小節追加
          </button>
        </div>
      </div>

      <div className="sym-group">
        <span className="sym-label">小節の挿入 / 削除（カーソル位置）</span>
        <div className="sym-row">
          <button onClick={onInsertAfter}>後ろに1小節挿入</button>
          <button
            className="danger"
            disabled={measureCount <= 1}
            onClick={onDelete}
          >
            この小節を削除
          </button>
        </div>
      </div>
    </div>
  )
}
