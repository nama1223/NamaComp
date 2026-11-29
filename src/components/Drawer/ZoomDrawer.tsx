interface ZoomDrawerProps {
  zoomY: number
  zoomX: number
  onSetZoomY: (z: number) => void
  onSetZoomX: (z: number) => void
  onReset: () => void
  layoutMode: 'wrap' | 'scroll'
  onSetLayoutMode: (m: 'wrap' | 'scroll') => void
  onPreview: () => void
  pitchView: 'written' | 'concert'; onSetPitchView: (v: 'written'|'concert')=>void
  bandAlpha:number; onSetBandAlpha:(v:number)=>void
  focusPart:boolean; onSetFocusPart:(v:boolean)=>void
}

const MIN = 0.4
const MAX = 3
const STEP = 0.1

function clamp(z: number): number {
  return Math.min(MAX, Math.max(MIN, Math.round(z * 100) / 100))
}

export function ZoomDrawer({
  zoomY,
  zoomX,
  onSetZoomY,
  onSetZoomX,
  onReset,
  layoutMode,
  onSetLayoutMode,
  onPreview,
  pitchView,onSetPitchView,bandAlpha,onSetBandAlpha,focusPart,onSetFocusPart,
}: ZoomDrawerProps) {
  return (
    <div className="drawer-content symbols">
      <div className="sym-group">
        <span className="sym-label">音高の表示</span><div className="sym-row"><button className={pitchView==='written'?'active':''} onClick={()=>onSetPitchView('written')}>記譜（楽器の音）</button><button className={pitchView==='concert'?'active':''} onClick={()=>onSetPitchView('concert')}>実音（コンサート）</button></div>
      </div>
      <div className="sym-group"><span className="sym-label">段の帯</span><div className="sym-row"><button onClick={()=>onSetBandAlpha(Math.max(0,Math.round((bandAlpha-.01)*100)/100))}>◀</button><span className="sym-value">{Math.round(bandAlpha/0.12*100)}%</span><button onClick={()=>onSetBandAlpha(Math.min(.12,Math.round((bandAlpha+.01)*100)/100))}>▶</button></div></div>
      <div className="sym-group"><span className="sym-label">フォーカスパート</span><div className="sym-row"><button className={focusPart?'active':''} onClick={()=>onSetFocusPart(!focusPart)}>カーソルの段だけ表示{focusPart?'：ON':''}</button></div></div>
      <div className="sym-group">
        <span className="sym-label">縦の倍率（音符サイズ）</span>
        <div className="sym-row">
          <button onClick={() => onSetZoomY(clamp(zoomY - STEP))}>◀</button>
          <span className="sym-value">{Math.round(zoomY * 100)}%</span>
          <button onClick={() => onSetZoomY(clamp(zoomY + STEP))}>▶</button>
        </div>
      </div>

      <div className="sym-group">
        <span className="sym-label">横の倍率（音符の間隔）</span>
        <div className="sym-row">
          <button onClick={() => onSetZoomX(clamp(zoomX - STEP))}>◀</button>
          <span className="sym-value">{Math.round(zoomX * 100)}%</span>
          <button onClick={() => onSetZoomX(clamp(zoomX + STEP))}>▶</button>
        </div>
      </div>

      <div className="sym-group">
        <span className="sym-label">五線の表示</span>
        <div className="sym-row">
          <button
            className={layoutMode === 'wrap' ? 'active' : ''}
            onClick={() => onSetLayoutMode('wrap')}
          >
            折り返し（段組み）
          </button>
          <button
            className={layoutMode === 'scroll' ? 'active' : ''}
            onClick={() => onSetLayoutMode('scroll')}
          >
            横スクロール（1段つなぎ）
          </button>
        </div>
      </div>

      <div className="sym-group">
        <span className="sym-label">出力</span>
        <div className="sym-row">
          <button onClick={onReset}>倍率を100%に</button>
          <button onClick={onPreview}>印刷プレビュー</button>
        </div>
      </div>
    </div>
  )
}
