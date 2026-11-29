interface CursorBarProps {
  measureIndex: number
  measureCount: number
  elementIndex: number
  elementCount: number
  /** Move the insert cursor by ±1 element (wraps across measures). */
  onStep: (delta: number) => void
  /** Jump the cursor to the previous/next measure. */
  onMeasure: (delta: number) => void
  swipeEdit: boolean
  onToggleSwipe: () => void
}

// Thin strip between the staff and the input area: shows where the insert
// cursor is, nudges it precisely (which a touch tap can't), edits the
// target's pitch/value, and toggles the input method — all in one place.
export function CursorBar({
  measureIndex,
  measureCount,
  elementIndex,
  elementCount,
  onStep,
  onMeasure,
  swipeEdit,
  onToggleSwipe,
}: CursorBarProps) {
  return (
    <div className="cursor-bar">
      <div className="cbar-nav">
        <button
          aria-label="前の小節へ"
          title="前の小節へ"
          disabled={measureIndex <= 0}
          onClick={() => onMeasure(-1)}
        >
          ⏮
        </button>
        <button
          aria-label="カーソルを左へ"
          title="カーソルを左へ"
          onClick={() => onStep(-1)}
        >
          ◀
        </button>
        <span className="cbar-pos">
          <b>{measureIndex + 1}</b>
          <span className="cbar-sep">/{measureCount}</span>
          <span className="cbar-unit">小節</span>
          <span className="cbar-el">
            {Math.min(elementIndex, elementCount)}/{elementCount}
          </span>
        </span>
        <button
          aria-label="カーソルを右へ"
          title="カーソルを右へ"
          onClick={() => onStep(1)}
        >
          ▶
        </button>
        <button
          aria-label="次の小節へ"
          title="次の小節へ"
          disabled={measureIndex >= measureCount - 1}
          onClick={() => onMeasure(1)}
        >
          ⏭
        </button>
      </div>

      <button className={swipeEdit ? 'cbar-swipe active' : 'cbar-swipe'} onClick={onToggleSwipe}>スワイプ編集</button>

    </div>
  )
}
