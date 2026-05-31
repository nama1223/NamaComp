# NamaComp 引き継ぎ文書

最終更新: 2026-05-31 / 最新コミット時点: `b8e4a65`

このファイルは、別の Claude セッション（メモリ無し）が作業を引き継ぐための
**自己完結した**まとめです。まずこれを通読してください。

---

## 0. 一行で言うと

スマホでも使える **MuseScore / Flat.io 風のブラウザ楽譜作成アプリ**。
React + Vite + TypeScript + VexFlow 5 製。GitHub Pages 配信。

目標レベルは「中程度」。出版クオリティではなく、(1) 演奏に使える程度、
(2) 移動中に下書き入力して PC の高級ソフトへ引き継ぐ用途。

---

## 1. 場所・配信・運用ルール（重要）

- ローカル: `C:\Users\nama1\Desktop\出力ファイル\FFFTP\Composer`
- GitHub: `https://github.com/nama1223/NamaComp`
- 配信: **GitHub Pages**。`npm run build` が `docs/` に出力 → コミットすると公開。
  URL: `https://nama1223.github.io/NamaComp/`
- `vite.config.ts`: build 時のみ `base=/NamaComp/`、dev は `base=/`。`outDir=docs`。

### ユーザー指示の運用ルール（必ず守る）
1. **変更後は確認不要で自動的に GitHub へ commit & push する。**
2. **作業前に必ず最新のリモートを pull**（古いローカルから始めない）。
3. **印刷は Chrome の印刷ダイアログに依存しない**（実ファイルとして PDF を生成する）。
4. コミットメッセージ末尾は `Co-Authored-By: Claude <noreply@anthropic.com>` 等。
5. UI 文言・コメントは日本語中心。ユーザーは日本語。
6. テスト用に入れた音符は **必ず消して**元のクリーンな状態に戻してからコミット
   （ユーザーの楽譜を汚さない。localStorage を直接編集して空にするのが速い。後述）。

---

## 2. 技術スタック

- React 18 + Vite 6 + TypeScript（厳格め）
- 楽譜描画: **VexFlow 5.0.0**（v4系と API が違うので注意。`firstNote`/`lastNote` は
  camelCase、`numNotes`/`notesOccupied` 等）
- 再生音源: **soundfont-player**（General MIDI、CDN からサンプル取得・動的 import）
- PDF: **jsPDF**（Canvas ラスタライズ → PNG → addImage。svg2pdf は使わない）
- mp3: `@breezystack/lamejs`
- データモデルは自前（`src/types/score.ts`）。VexFlow は描画専用に分離。

### コマンド
- `npm run dev` … Vite dev (base=/、http://localhost:5173)
- `npm run build` … 型は別途 `npx tsc --noEmit` で確認、build は `docs/` に出力
- `npx tsc --noEmit` … 型チェック（コミット前に必ず通す）

---

## 3. データモデル（`src/types/`）

```
Score {
  fileName, tempo (♩BPM), time {beats, beatType}, keyFifths (調号:-7..7),
  parts: Part[]
}
Part { name, fullName, clef, transpose(半音), measures: Measure[] }
Measure {
  voices: NoteElement[][]      // ★ 必ず voices を使う（旧 elements は廃止）
  clef?, keyFifths?, time?, tempo?   // 任意の途中変更上書き（その小節以降に持続）
}
NoteElement =
  | { id, kind:'note', pitches: Pitch[], duration: Duration,
      articulations?, tieStart?, slurStart?, slurStop?, dynamic? }
  | { id, kind:'rest', duration: Duration, ... }
Pitch { step:'C'..'B', octave, alter:-2..2 }     // alter は絶対値
Duration { value:1|2|4|8|16|32|64, dots, tuplet?:{actual,normal} }
Cursor { partIndex, measureIndex, voiceIndex, elementIndex }   // voiceIndex は常に0運用（後述）
```

- **記譜音(written)を保存**。実音(sounding) = `written + part.transpose`。
  再生・MIDI・プレビュー音は実音、五線表示は記譜音。
- 途中変更（調号/拍子/テンポ/音部）は「変更した小節」にだけ上書きを保存し、
  以降の小節は前方伝播で継承。実効値は `keyTimeline/timeTimeline/tempoTimeline`
  （`src/model/score.ts`）で計算する。**単一小節の `measure.time` だけ見ると
  後続小節で誤る**ので必ず timeline 関数を使う。

---

## 4. ファイル構成（`src/`）

- `App.tsx` … 画面全体の組み立て・編集ハンドラの中心。**ここが司令塔**。
- `types/{score,editor}.ts` … 型定義
- `model/`
  - `score.ts` … 楽譜生成・不変編集 op・`keyTimeline/timeTimeline/tempoTimeline`・
    `transposeScore`・`addMeasures` 等
  - `duration.ts` … `durationToWholeFraction`(付点/連符込)・`measureCapacityWhole`・
    `wouldOverflow`・`NOTE_VALUES`
  - `pitch.ts` … `pitchToMidi/midiToPitch/midiToFreq`・`keyAlterForStep`(調号→step別変化)
  - `instruments.ts` … 楽器プリセット（name/fullName/clef/transpose/group、最大36段）
- `render/`
  - `VexRenderer.tsx` … ★ 画面描画の本体（巨大）。`drawMeasure(args)` を export し
    print と共有。可変幅小節・ズーム・カーソル/プレビュー/選択/プレイヘッド・
    ゴースト休符・臨時記号自動付与など全部ここ。
  - `printRenderer.ts` … PDF/印刷用に各 A4 ページを Canvas に描画（drawMeasure 再利用）
  - `vexMap.ts` … モデル→VexFlow StaveNote 変換（`pitchToVexKey` が alter をキーに符号化）
  - `fonts.ts` … 音符フォント(Bravura/Leland/Petaluma)管理
- `state/`
  - `useScore.ts` … 楽譜状態＋undo/redo（単一オブジェクトで原子化）・localStorage 永続化
  - `useInputState.ts` … ピッカー状態(PickerState)・カーソル・編集モード・クリップボード
  - `useSettings.ts` … `theme/musicFont/zoomY/zoomX/layoutMode/inputMethod`
  - `usePlayback.ts` … 再生制御＋プレイヘッド(rAF)
- `audio/`
  - `player.ts` … ★ 再生。`Player` クラス。**soundfont-player で GM 音源再生**、
    失敗時はオシレータ(`scheduleNote`)へフォールバック。`scoreToEvents` は
    freq/midi/inst 全部持つ。WAV/mp3 のオフライン書出しはオシレータのまま。
  - `preview.ts` … 単音プレビュー `playTone(freq)`
  - `render.ts`/`encode.ts` … オフラインレンダ→WAV/mp3
- `io/`
  - `musicxml.ts` … MusicXML 3.1 入出力
  - `midi.ts` … SMF Format1 書出し。`gmProgram(part)` を export（player が流用）
  - `midiImport.ts` … SMF 読み込み(基本版)。`importMIDI(bytes)→Score`。64分グリッド量子化・
    track/channelごとに1声部・和音/重なり近似・休符は隙間から復元・最初のtempo/拍子/調号採用・
    音高=記譜(transpose0)。**書出し↔読込の往復は素直なケースで一致(検証済)**。
    限界: タイ越えの視覚タイ未描画/トリル等の細かい音価/多声部/楽器移調の復元は非対応。
  - `pdf.ts` … `exportPDF(score, fileName)`
  - `download.ts` … text/bytes ダウンロード
- `components/`
  - `TopBar.tsx` … 上部バー。☰メニュー（読み込み/書き出しはドリルダウン submenu）
  - `StaffArea.tsx` … 五線スクロール領域・ドラッグスクロール・ピンチ/Ctrlズーム。
    `children` をオーバーレイ表示（浮動ボタン等）
  - `ScoreManager.tsx` … 編成（パート追加/削除/並替/楽器変更、最大36段）
  - `PrintPreview.tsx` … 印刷プレビュー＋「PDFを保存」
  - `Drawer/` … `DrawerRail`(下部ツールバー＝ドロワー切替) + 各ドロワー
    (`SymbolDrawer`記号 / `MeasureDrawer`小節 / `SelectionDrawer`選択 /
    `ExpressionDrawer`表現 / `ZoomDrawer`表示 / `PlaybackDrawer`再生)
  - `input/` … `InputArea`(左に縦タブで方式切替) / `PickerRollInput`(ロール) /
    `Wheel`(5項目スライドホイール) / `KeyboardInput`(ピアノ鍵盤) / `CursorBar`(後述)
- `index.css` … 全スタイル（モバイルファースト、CSS変数でテーマ）。永続化キー:
  `namacomp_score_v1` / `namacomp_settings_v1`

---

## 5. UI の現状レイアウト（上から下）

1. **TopBar**（zen 時は非表示）: ☰メニュー / タイトル(ファイル名編集)
2. **StaffArea**（flex:1、最大化）: 五線。右下隅に**浮動ボタン**(再生/元に戻す/やり直し
   `.float-actions/.fa-btn`)。右上隅に **zen トグル**(`.zen-toggle` ⤡/⤢ = 全UI非表示)
3. **下部ツールバー** `.toolbar`（ドロワー切替のみ・中央寄せ・狭幅で2段折返し）
4. **CursorBar** `.cursor-bar`: ⏮◀ [位置: N/総数 小節 i/総数] ▶⏭ ＋ 編集スクラバ
   (音程▲▼/音価▲▼: 選択 or カーソル音符に適用、スクロール/スワイプ対応)
5. **InputArea** `.input-area`: 左に縦タブ「ロール/鍵盤」、本体はピッカー or 鍵盤。
   鍵盤モードだけ高め(`.input-keyboard`)

zen モード(`zen` state)= TopBar/ツールバー/CursorBar/InputArea を隠し五線のみ。

---

## 6. 非自明な仕様・ハマりどころ（最重要）

- **ズーム**: `zoomY` は `ctx.scale(zoomY,zoomY)` で字形＋小節幅を一括スケール（歪み無）。
  横の追加広がりは `hstretch=zoomX`（logical 横のみ伸縮）。**非均一 `ctx.scale(x,y)` は
  字形を歪めるので禁止**。クリック座標は `/zoomY` で逆変換。
- **可変幅小節**: `colNoteW[mi]=max(MEASURE_W*hstretch, 30+音符数*30)`。一律幅にすると
  音符が小節線をはみ出す。
- **臨時記号**: 手動で付けず `Accidental.applyAccidentals(vexVoices, keyName)` に一任。
  `pitchToVexKey` が alter をキー自体に符号化(`f#/4`,`f/4`)。これで♯後の♮等が正しく出る。
- **調号追従入力**: ピッカーで♯/♭/♮ 未指定なら「現在の実効調号どおり」の音で入力
  （ト長調で「ファ」→F♯）。♮トグルで本位。`App.currentAlter()` が
  `keyAlterForStep(effKeyFifths, step)` を使う。**プレビュー/確定音符は App 側で構築**
  （`useInputState` の previewNote/buildNote は未使用の旧実装）。
- **ゴースト休符（薄い休符ガイド）**: 未入力の残り拍を薄い休符で `drawMeasure` 内に
  追加。これで音符が**実拍位置**に並ぶ（4/4で♩1つが小節中央＝2/4に見える問題の解消）。
  **表示専用**(`guide:true` の時だけ。print は `guide` 無し=従来=空小節は全休符センター)。
  realNotes/built には入れない＝ヒットボックス/連符/タイ/model に影響しない。
  並びは `ghostRestValues().reverse()` で**小さい休符を音符側(左)**に置く。
- **ホイール方向**: `Wheel.tsx` はスワイプ符号とスライドアニメ符号が**対になっている**。
  片方だけ反転すると「アニメは正しいが選ばれる値が逆」になる。両方セットで扱うこと。
  現状: スワイプ上→下の項目(低い音)、スクロール上→高い音（直接操作・自然）。
- **移調楽器**: 再生/プレビュー/MIDI は実音 = `written + part.transpose`。
  B♭楽器(transpose -2)で「ド」→ 実音 B♭。記譜は C のまま。
- **声部(voice)**: UI 上は**全面撤廃**（単一声部運用、cursor.voiceIndex は常に0）。
  model の `voices:[][]` 構造と多声部描画コードは**休眠状態で残置**（呼ばれない）。
  復活させたいなら MeasureDrawer の声部UIと App の声部関数を戻す。
- **削除＝バックスペース挙動**: ロール/鍵盤の「削除」(`commitDelete`) は
  **カーソル直前の音符を削除して1つ戻る**（小節頭なら前小節末尾へ）。
- **カーソルのクランプ**: undo/redo/小節削除でカーソルが範囲外を指さないよう、
  App に `useEffect([score.score])` でクランプ済み（同一参照を返して無限ループ回避）。
- **コピペ（小節境界を保持）**: クリップボードは `NoteElement[][]`（コピー元の小節ごと）。
  コピー/カット=`collectRangeGrouped`、貼付=`insertGroups`（各小節グループを連続する
  小節へ配分・不足分は小節を自動追加）。**flat な `collectRange`/`insertElements` で
  貼ると複数小節が1小節に詰め込まれる**ので grouped 版を使うこと。
- **再生(soundfont)**: 初回再生で CDN(gleitz MusyngKite)からサンプルを読むので少し待つ。
  オフライン/失敗時はオシレータ音へ自動フォールバック。読込中は `startAt=Infinity` で
  プレイヘッド据え置き、停止判定は `this.ctx !== ctx`。

---

## 7. テスト手順（Claude Preview MCP）

- preview MCP はセッション cwd(`RecPlay/src`)基準。`RecPlay/src/.claude/launch.json` に
  `namacomp`（`npm --prefix <Composer> run dev`）のシムがある想定。`preview_start` で起動。
- **大規模編集後は Vite の HMR が壊れて「method-tabs が出ない」「order of Hooks」
  「[vite] Failed to reload」等が出ることがある**。`npm run build` が通れば実害なし。
  **preview_stop → preview_start で dev サーバ再起動**すると解消（full reload では不十分な場合あり）。
  コンソールのエラーは古いタイムスタンプ(`?t=...`)の HMR 残骸のことが多い。
- `preview_eval` の `.click()` 直後は再描画前の値を読むことがある → `await setTimeout` で待つ。
- localStorage を直接書けばテストデータの投入/掃除が速い:
  ```js
  // 全音符を消してクリーンに
  const s = JSON.parse(localStorage.getItem('namacomp_score_v1'));
  for (const p of s.parts) for (const m of p.measures)
    m.voices = (m.voices.length?m.voices:[[]]).map(()=>[]);
  localStorage.setItem('namacomp_score_v1', JSON.stringify(s));
  location.reload();
  ```
- 再生がサンプル音源か判定: `createBufferSource` 呼出し数>0 なら soundfont、
  `createOscillator`>0 ならフォールバック。

---

## 8. 直近のセッションでやったこと（2026-05-31, Opus 4.8）

「実用性が足りない」というユーザー要望で UX を大改修。主なもの:
- ドロワーを左サイドバー→**下部横並びツールバー**化（横幅＝1段の小節数を最優先）
- **カーソルバー**新設（前後の音符/小節移動・位置表示・音程/音価編集スクラバ）
- **zen モード**（UI 全消し）/ ピッカーロールを2段の整然レイアウトに刷新
- 超過時の赤は「これから入れる音符だけ」/ 拍子入力をステッパー化(3/5 等の無効拍子を排除)
- 入力ロジック点検: 途中挿入での誤自動送り修正・曲中拍子変更後の容量判定修正
- **調号追従入力＋♮トグル**・**曲中の調号変更**・削除をバックスペース挙動に統一
- ピッカー回転方向バグ修正・**移調楽器のプレビュー音**・**ピッカー確定音**
- **ゴースト休符**（残り拍を薄い休符で表示＝拍位置スペーシング修正、左から帳尻合わせ）
- 五線の左寄せ(LABEL_W 縮小)・操作ボタンを五線右下に浮動・声部撤廃・☰メニュー整理
- **再生を GM 音源(soundfont)化**（パートの楽器音色・実音・CDN＋フォールバック）

---

## 9. 未実装・既知の制約・ロードマップ

- Google Drive 保存（Cloudflare Workers。ユーザーから後回し指示）。
- MIDI 書出しの曲中テンポ/強弱反映（現状は全体テンポのみ）、強弱/テンポの MusicXML 取込。
- 調号変更時のキャンセル♮表示（新キーは描くが、前キーの打消し♮は未対応）。
- WAV/mp3 書出しは GM 音源化していない（オシレータのまま）。
- soundfont はネット必須（オフラインはフォールバック音）。self-host も将来検討。
- ゴースト休符の分解は近似（厳密な拍グルーピングではない）。
- デスクトップ幅で入力エリア右側に余白（優先度低）。
- バンドルが大きい（VexFlow 等）。コード分割の余地あり。

---

## 10. 次に着手するときの流れ

1. `git pull` で最新化。
2. `npm install`（soundfont-player 等の依存）→ `npm run dev`。
3. 変更 → `npx tsc --noEmit` → `npm run build` → テストデータ掃除 →
   `git add -A && git commit && git push`。
4. 困ったら本書の §6（非自明仕様）と §7（テスト手順）を参照。
