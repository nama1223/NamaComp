import type { InputMethod } from '../../types/editor'
import type { PickerState } from '../../state/useInputState'
import { PickerRollInput } from './PickerRollInput'
import { KeyboardInput } from './KeyboardInput'

interface InputAreaProps {
  method: InputMethod
  onSwitchMethod: () => void
  picker: PickerState
  patch: (p: Partial<PickerState>) => void
  onCommitNote: () => void
  onCommitRest: () => void
  onCommitMidi: (midi: number) => void
  onCommitDelete: () => void
  overflow: boolean
  overflowWhole: number
  concert: boolean
  onPreviewTone: (midi: number) => void
  /** Transposition of the cursor's part (for the keyboard preview tone). */
  partTranspose: number
  onSemitone:(delta:number)=>void
}

// A slim method toggle sits on the left edge (always visible, costs no extra
// row); the rest is the picker / keyboard body.
export function InputArea(props: InputAreaProps) {
  const { method, onSwitchMethod } = props

  return (
    <section className={`input-area input-${method}`}>
      <div className="method-tabs" role="group" aria-label="入力方式">
        <button
          className={method === 'picker' ? 'active' : ''}
          onClick={() => method !== 'picker' && onSwitchMethod()}
        >
          ロール
        </button>
        <button
          className={method === 'keyboard' ? 'active' : ''}
          onClick={() => method !== 'keyboard' && onSwitchMethod()}
        >
          鍵盤
        </button>
      </div>

      <span className="input-mode-badge">{props.concert ? '実音で入力中' : '記譜で入力中'}</span>
      <div className="input-body">
        {method === 'picker' ? (
          <PickerRollInput
            picker={props.picker}
            patch={props.patch}
            onCommitNote={props.onCommitNote}
            onCommitRest={props.onCommitRest}
            onCommitDelete={props.onCommitDelete}
            overflow={props.overflow}
            overflowWhole={props.overflowWhole}
            onSemitone={props.onSemitone}
          />
        ) : (
          <KeyboardInput
            picker={props.picker}
            patch={props.patch}
            onCommitMidi={props.onCommitMidi}
            onCommitDelete={props.onCommitDelete}
            overflow={props.overflow}
            partTranspose={props.partTranspose}
            concert={props.concert}
            overflowWhole={props.overflowWhole}
            onPreviewTone={props.onPreviewTone}
          />
        )}
      </div>
    </section>
  )
}
