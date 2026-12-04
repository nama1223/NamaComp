import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { NoteElement, Score } from '../types/score'
import type { Cursor } from '../types/editor'
import type { MusicFontName } from '../render/fonts'
import { VexRenderer, type ClickTarget } from '../render/VexRenderer'
import type { SelMethod, SelGranularity } from '../types/editor'

interface StaffAreaProps {
  score: Score
  zoomY: number
  zoomX: number
  layoutMode?: 'wrap' | 'scroll'
  dark?: boolean
  /** Pinch / ctrl-wheel adjust the vertical (size) scale. */
  onZoomY: (zoom: number) => void
  cursor: Cursor
  preview: NoteElement | null
  previewOverflow: boolean
  onCellClick: (
    partIndex: number,
    measureIndex: number,
    target?: ClickTarget,
  ) => void
  onPartClick?: (partIndex: number) => void
  eraser?: boolean
  selectMode?: boolean
  onSelectRect?: (
    hits: {
      partIndex: number
      measureIndex: number
      voiceIndex: number
      elementIndex: number
    }[],
  ) => void
  selectedIds?: ReadonlySet<string>
  anchorId?: string | null
  selMethod?: SelMethod
  onSelMethod?: (method: SelMethod) => void
  onSetSelection?: React.ComponentProps<typeof VexRenderer>['onSetSelection']
  selGranularity?: SelGranularity
  onSelGranularity?: (granularity: SelGranularity) => void
  playMeasure?: number | null
  fontToken: MusicFontName
  bandAlpha?: number
  hiddenParts?: Record<string, boolean>
  overflowWhole?: number
  swipeEdit?: boolean
  onSwipePitch?: React.ComponentProps<typeof VexRenderer>['onSwipePitch']
  onSwipeDuration?: React.ComponentProps<typeof VexRenderer>['onSwipeDuration']
  onNoteTap?: React.ComponentProps<typeof VexRenderer>['onNoteTap']
  onSwipeEnd?: () => void
  swipeInfo?: { title: string; sub: string } | null
  children?: ReactNode
}

const ZOOM_MIN = 0.4
const ZOOM_MAX = 3

function clampZoom(z: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))
}

export function StaffArea({
  score,
  zoomY,
  zoomX,
  layoutMode,
  dark,
  onZoomY,
  cursor,
  preview,
  previewOverflow,
  onCellClick,
  onPartClick,
  eraser,
  selectMode,
  onSelectRect,
  selectedIds,
  anchorId,
  selMethod,
  onSelMethod,
  onSetSelection,
  selGranularity,
  onSelGranularity,
  playMeasure,
  fontToken,
  bandAlpha,
  hiddenParts,
  overflowWhole,
  swipeEdit,
  onSwipePitch,
  onSwipeDuration,
  onNoteTap,
  onSwipeEnd,
  swipeInfo,
  children,
}: StaffAreaProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)

  // Track container width so the renderer can wrap systems sensibly.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w) setWidth(w)
    })
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  // Pinch-to-zoom (two pointers) + ctrl/⌘ + wheel.
  const pinch = useRef<{ startDist: number; startZoom: number } | null>(null)
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map())

  // Mouse drag-to-pan. Touch keeps native pan-x/pan-y scrolling.
  const pan = useRef<{
    startX: number
    startY: number
    sl: number
    st: number
    moved: number
  } | null>(null)
  const dragged = useRef(false)

  function dist() {
    const pts = [...pointers.current.values()]
    if (pts.length < 2) return 0
    const dx = pts[0].x - pts[1].x
    const dy = pts[0].y - pts[1].y
    return Math.hypot(dx, dy)
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return
      const el = scrollRef.current
      if (!el) return
      pan.current = {
        startX: e.clientX,
        startY: e.clientY,
        sl: el.scrollLeft,
        st: el.scrollTop,
        moved: 0,
      }
      return
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      pinch.current = { startDist: dist(), startZoom: zoomY }
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    if (e.pointerType === 'mouse') {
      const p = pan.current
      const el = scrollRef.current
      if (!p || !el) return
      const dx = e.clientX - p.startX
      const dy = e.clientY - p.startY
      p.moved = Math.max(p.moved, Math.abs(dx) + Math.abs(dy))
      el.scrollLeft = p.sl - dx
      el.scrollTop = p.st - dy
      return
    }
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pointers.current.size === 2) {
      const d = dist()
      if (d > 0 && pinch.current.startDist > 0) {
        onZoomY(
          clampZoom((pinch.current.startZoom * d) / pinch.current.startDist),
        )
      }
    }
  }
  function endPointer(e: React.PointerEvent) {
    if (e.pointerType === 'mouse') {
      if (pan.current) {
        dragged.current = pan.current.moved > 5
        pan.current = null
      }
      return
    }
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
  }

  // Swallow the click that ends a drag so it doesn't move the cursor.
  function onClickCapture(e: React.MouseEvent) {
    if (dragged.current) {
      e.stopPropagation()
      dragged.current = false
    }
  }

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    function onWheel(e: WheelEvent) {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      onZoomY(clampZoom(zoomY * (1 - e.deltaY * 0.0015)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomY, onZoomY])

  return (
    <div className="staff-stage">
      {selectMode && <div className="selection-switchers" aria-label="選択方法">
        <div className="segmented"><button className={selMethod==='range'?'active':''} onClick={()=>onSelMethod?.('range')}>始点・終点</button><button className={selMethod==='check'?'active':''} onClick={()=>onSelMethod?.('check')}>チェックボックス</button></div>
        {selMethod !== 'check' && <div className="segmented"><button className={selGranularity==='note'?'active':''} onClick={()=>onSelGranularity?.('note')}>音符</button><button className={selGranularity==='measure'?'active':''} onClick={()=>onSelGranularity?.('measure')}>小節</button></div>}
      </div>}
      {children}
      {swipeInfo && <div className="swipe-loupe"><div className="swipe-loupe-title">{swipeInfo.title}</div><div className="swipe-loupe-sub">{swipeInfo.sub}</div></div>}
      <div
        className="staff-scroll"
        ref={scrollRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={endPointer}
        onClickCapture={onClickCapture}
      >
        <VexRenderer
          score={score}
          zoomY={zoomY}
          zoomX={zoomX}
          layoutMode={layoutMode}
          dark={dark}
          containerWidth={width}
          cursor={cursor}
          preview={preview}
          previewOverflow={previewOverflow}
          onCellClick={onCellClick}
          onPartClick={onPartClick}
          selectMode={selectMode}
          onSelectRect={onSelectRect}
          eraser={eraser}
          selectedIds={selectedIds}
          selMethod={selMethod}
          onSetSelection={onSetSelection}
          anchorId={anchorId}
          playMeasure={playMeasure}
          fontToken={fontToken}
          bandAlpha={bandAlpha}
          hiddenParts={hiddenParts}
          overflowWhole={overflowWhole}
          swipeEdit={swipeEdit}
          onSwipePitch={onSwipePitch}
          onSwipeDuration={onSwipeDuration}
          onNoteTap={onNoteTap}
          onSwipeEnd={onSwipeEnd}
        />
      </div>

    </div>
  )
}
