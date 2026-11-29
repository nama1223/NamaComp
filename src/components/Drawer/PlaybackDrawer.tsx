interface PlaybackDrawerProps {
  parts: {id:string;name:string}[]; partMix: Record<string,{m?:boolean;s?:boolean;v?:number}>; onPartMix:(id:string,patch:{m?:boolean;s?:boolean;v?:number})=>void
  tempo: number
  onTempo: (bpm: number) => void
  isPlaying: boolean
  onPlay: () => void
  onStop: () => void
  cursorMeasureIndex: number
  cursorTempo: number
  hasMeasureTempo: boolean
  onSetMeasureTempo: (bpm: number | undefined) => void
}

export function PlaybackDrawer({
  tempo,
  onTempo,
  isPlaying,
  onPlay,
  onStop,
  cursorMeasureIndex,
  cursorTempo,
  hasMeasureTempo,
  onSetMeasureTempo,
  parts,partMix,onPartMix,
}: PlaybackDrawerProps) {
  return (
    <div className="drawer-content">
      <div className="playback">
        <button
          className="play-btn"
          aria-label={isPlaying ? '一時停止' : '再生'}
          onClick={onPlay}
        >
          {isPlaying ? '⏸' : '▶'}
        </button>
        <button className="play-btn" aria-label="停止" onClick={onStop}>
          ■
        </button>

        <div className="tempo">
          <span>全体 ♩=</span>
          <button onClick={() => onTempo(Math.max(20, tempo - 5))}>◀</button>
          <span className="tempo-val">{tempo}</span>
          <button onClick={() => onTempo(Math.min(300, tempo + 5))}>▶</button>
        </div>
      </div>

      <div className="sym-group">
        <span className="sym-label">パート別ミキサー</span>{parts.map(p=>{const m=partMix[p.id]??{};return <div className="mix-row" key={p.id}><span>{p.name}</span><button className={m.m?'active':''} onClick={()=>onPartMix(p.id,{m:!m.m})}>M</button><button className={m.s?'active':''} onClick={()=>onPartMix(p.id,{s:!m.s})}>S</button><button onClick={()=>onPartMix(p.id,{v:Math.max(0,(m.v??100)-10)})}>◀</button><span>{m.v??100}</span><button onClick={()=>onPartMix(p.id,{v:Math.min(100,(m.v??100)+10)})}>▶</button></div>})}
      </div>
      <div className="sym-group">
        <span className="sym-label">
          曲中テンポ（{cursorMeasureIndex + 1}小節目から）
        </span>
        <div className="sym-row">
          <button
            onClick={() => onSetMeasureTempo(Math.max(20, cursorTempo - 5))}
          >
            ◀
          </button>
          <span className="sym-value">♩={cursorTempo}</span>
          <button
            onClick={() => onSetMeasureTempo(Math.min(300, cursorTempo + 5))}
          >
            ▶
          </button>
          <button
            className="danger"
            disabled={!hasMeasureTempo}
            onClick={() => onSetMeasureTempo(undefined)}
          >
            解除
          </button>
        </div>
      </div>
    </div>
  )
}
