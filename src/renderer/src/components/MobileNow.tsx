// 지금 재생 on a narrow window (Halftone side panel): Spotify mobile's full
// player. Collapse ▾ · "작품에서 재생 중" · ⋯ on top, the art (with the
// subtitle over it), title + ♥, seek bar with the times under it, the big
// round play in the middle of the transport, a utility row, then cards:
// 자막 (expands to the whole panel), 북마크, 작품.
import { useState } from 'react'
import type { JSX } from 'react'
import { useStore } from '../store'
import { media, next, prev, seek, skip, toggle } from '../player'
import { Lyrics, Stage, SubBar, SubsToggle, TrackListToggle } from './NowView'
import { TrackList } from './WorkPage'
import { RateControl, SeekBar, SleepControl, Volume } from './NowBar'
import SubEditor from './SubEditor'
import { BookmarkButton } from './Bookmarks'
import { FavButton, GroupButton, Popover, SHEET_MS, useAnchor, useExit, useCoverColour } from './ui'
import { lyricsTheme, trackLabel } from '../workInfo'
import {
  BedtimeIcon,
  EditIcon,
  Forward5Icon,
  KeyboardArrowDownIcon,
  KeyboardArrowLeftIcon,
  KeyboardArrowRightIcon,
  LibraryMusicIcon,
  LyricsIcon,
  MoreHorizIcon,
  PauseIcon,
  PlayArrowIcon,
  RepeatIcon,
  RepeatOneIcon,
  Replay5Icon,
  ShuffleIcon,
  SkipNextIcon,
  SkipPreviousIcon,
  SpeedIcon, UpdateDisabledIcon, UpdateIcon } from './icons'

function collapse(): void {
  const st = useStore.getState()
  if (st.historyAt > 0) st.navBack()
  else st.setView('library')
}

const seLabel = (se?: string): string => (se === 'on' ? 'SE 포함' : se === 'off' ? 'SE 제외' : '')

function PlayBig(): JSX.Element {
  const playing = useStore((s) => s.playing)
  return (
    <button className="mn-play" title="재생 / 일시정지 (Space)" onClick={toggle}>
      {playing ? <PauseIcon /> : <PlayArrowIcon />}
    </button>
  )
}

function Transport(): JSX.Element {
  const step = useStore((s) => s.settings?.seekStep ?? 5)
  return (
    <div className="mn-transport">
      <button className="mini icon mn-tb" title="이전 트랙" onClick={prev}>
        <SkipPreviousIcon />
      </button>
      <button className="mini icon mn-tb" title={`${step}초 뒤로`} onClick={() => skip(-step)}>
        <Replay5Icon />
      </button>
      <PlayBig />
      <button className="mini icon mn-tb" title={`${step}초 앞으로`} onClick={() => skip(step)}>
        <Forward5Icon />
      </button>
      <button className="mini icon mn-tb" title="다음 트랙" onClick={() => next()}>
        <SkipNextIcon />
      </button>
    </div>
  )
}

function Utility({ lyr, setLyr }: { lyr: boolean; setLyr: (b: boolean) => void }): JSX.Element {
  const s = useStore((x) => x.settings)
  const save = useStore((x) => x.saveSettings)
  const repeat = s?.repeat ?? 'off'
  return (
    <div className="mn-util">
      <div className="flat-group">
        <button className={`mini icon tb ${s?.shuffle ? 'on' : ''}`} title="무작위 재생" onClick={() => void save({ shuffle: !s?.shuffle })}>
          <ShuffleIcon />
        </button>
        <button
          className={`mini icon tb ${repeat !== 'off' ? 'on' : ''}`}
          title={repeat === 'off' ? '반복 사용 안 하기' : repeat === 'all' ? '작품 전체 반복' : '한 트랙 반복'}
          onClick={() => void save({ repeat: repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off' })}
        >
          {repeat === 'one' ? <RepeatOneIcon /> : <RepeatIcon />}
        </button>
      </div>
      <div className="flat-group">
        <BookmarkButton className="tb" />
        <SubsToggle />
        <button
          className={`mini icon tb ${lyr ? 'on' : ''}`}
          title={lyr ? '전체 자막 닫기' : '전체 자막 열기'}
          onClick={() => (setLyr(!lyr), useStore.setState({ trackList: false }))}
        >
          <LyricsIcon />
        </button>
        <TrackListToggle className="tb" onOpen={() => setLyr(false)} />
        <Volume />
      </div>
    </div>
  )
}

function MoreMenu(): JSX.Element {
  const now = useStore((s) => s.now)!
  const resume = useStore((s) => s.settings?.resume ?? true)
  const pop = useAnchor()
  const close = pop.close
  return (
    <>
      <button className={`mini icon ${pop.open ? 'on' : ''}`} title="더 보기" onClick={(e) => pop.toggle(e.currentTarget)}>
        <MoreHorizIcon />
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} closing={pop.closing} onClose={close}>
          <div className="menu">
            <button className="menu-item" onClick={() => (close(), void useStore.getState().openWork(now.work.id))}>
              <LibraryMusicIcon /> 작품 화면 열기
            </button>
            <button className="menu-item" onClick={() => (close(), useStore.setState({ editing: true }))}>
              <EditIcon /> 자막 편집
            </button>
            <div className="menu-sep" />
            <div className="menu-title">
              {resume ? <UpdateIcon /> : <UpdateDisabledIcon />} 이어 듣기
            </div>
            <div className="menu-opts">
              <button className={`mini ${resume ? 'on' : ''}`} onClick={() => void useStore.getState().saveSettings({ resume: true })}>
                켜기
              </button>
              <button className={`mini ${resume ? '' : 'on'}`} onClick={() => void useStore.getState().saveSettings({ resume: false })}>
                끄기
              </button>
            </div>
            <div className="menu-sep" />
            <div className="menu-title">
              <SpeedIcon /> 재생 속도
            </div>
            <RateControl />
            <div className="menu-sep" />
            <div className="menu-title">
              <BedtimeIcon /> 수면 타이머
            </div>
            <SleepControl />
          </div>
        </Popover>
      )}
    </>
  )
}

// The whole panel for one thing (full subtitles / the editor), with a small
// player at the bottom like Spotify's expanded lyrics.
// ▾ puts the sheet away; the editor adds its own ✕ (close without saving) at
// the header's right end
// The editor's player: the bar (times to the millisecond) a little higher,
// then [−N초 · −1프레임 · play · +1프레임 · +N초] centred (N = the player's
// skip step; a frame is 1/30 s)
const FRAME = 1 / 30
const fine = (s: number): string => {
  const ms = Math.max(0, Math.round(s * 1000))
  return `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`
}
function EditorFoot(): JSX.Element {
  const time = useStore((s) => s.time)
  const duration = useStore((s) => s.duration)
  const playing = useStore((s) => s.playing)
  const step = useStore((s) => s.settings?.seekStep ?? 5)
  const at = (t: number): void => seek(Math.min(Math.max(0, t), duration || t))
  return (
    <footer className="mn-sheet-foot se-foot">
      <div className={`seekbar fine ${playing ? 'playing' : ''}`}>
        <span className="t">{fine(time)}</span>
        <div className="seek-track">
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.001}
            value={Math.min(time, duration || 0)}
            onChange={(e) => seek(Number(e.target.value))}
            style={{ '--p': `${duration ? (time / duration) * 100 : 0}%` } as React.CSSProperties}
          />
        </div>
        <span className="t">{fine(duration)}</span>
      </div>
      <div className="se-foot-ctl flat-group">
        <button className="mini icon" title={`${step}초 뒤로`} onClick={() => at(media().currentTime - step)}>
          <Replay5Icon />
        </button>
        <button className="mini icon" title="1프레임 뒤로 (1/30초)" onClick={() => at(media().currentTime - FRAME)}>
          <KeyboardArrowLeftIcon />
        </button>
        <button className="mini icon on se-foot-play" title="재생 / 일시정지 (Space)" onClick={toggle}>
          {playing ? <PauseIcon /> : <PlayArrowIcon />}
        </button>
        <button className="mini icon" title="1프레임 앞으로 (1/30초)" onClick={() => at(media().currentTime + FRAME)}>
          <KeyboardArrowRightIcon />
        </button>
        <button className="mini icon" title={`${step}초 앞으로`} onClick={() => at(media().currentTime + step)}>
          <Forward5Icon />
        </button>
      </div>
    </footer>
  )
}

function Sheet({
  title,
  onClose,
  leaving,
  foot,
  fade,
  children
}: {
  title: string
  onClose: () => void
  leaving?: boolean
  fade?: boolean // blur in / out in place (Halftone's mode change) instead of sliding
  foot?: React.ReactNode // in place of the usual bar + play
  children: React.ReactNode
}): JSX.Element {
  const now = useStore((s) => s.now)!
  const g = now.work.groups.find((x) => x.key === now.groupKey)
  return (
    <div className={`mn-sheet ${fade ? 'fade' : ''} ${leaving ? 'leaving' : ''}`}>
      <header className="mn-head">
        <button className="mini icon" title="잠시 나가기" onClick={onClose}>
          <KeyboardArrowDownIcon />
        </button>
        <div className="mn-from">
          <span>{title}</span>
          <b>{g?.title}</b>
        </div>
        <span className="mn-head-gap" />
      </header>
      <div className="mn-sheet-body">{children}</div>
      {foot ?? (
        <footer className="mn-sheet-foot">
          <SeekBar />
          <PlayBig />
        </footer>
      )}
    </div>
  )
}

export default function MobileNow(): JSX.Element {
  const now = useStore((s) => s.now)!
  const colour = useCoverColour(now.work.cover) // 전체 자막 in the cover's colour
  const works = useStore((s) => s.works)
  const editing = useStore((s) => s.editing)
  const [lyr, setLyr] = useState(false) // 전체 자막 in place of the picture
  const lyrEx = useExit(lyr, SHEET_MS) // slides up in / down out
  const list = useStore((s) => s.trackList) // 목록, the same place
  const listEx = useExit(list, SHEET_MS)
  const editEx = useExit(editing, SHEET_MS)
  const w = now.work
  const g = w.groups.find((x) => x.key === now.groupKey)
  const fav = works.find((x) => x.id === w.id)?.favorite ?? w.favorite
  const groupIds = works.find((x) => x.id === w.id)?.groupIds ?? w.groupIds
  return (
    <div className="mnow">
      {w.cover && <div className="mn-bg" style={{ backgroundImage: `url("${window.api.thumbUrl(w.cover)}")` }} />}
      <div className="mn-scroll">
        <header className="mn-head">
          <button className="mini icon" title="접기" onClick={collapse}>
            <KeyboardArrowDownIcon />
          </button>
          <div className="mn-from">
            <span>작품에서 재생 중</span>
            <button onClick={() => void useStore.getState().openWork(w.id)}>{w.title}</button>
          </div>
          <MoreMenu />
        </header>

        {/* the picture, or the full subtitles in its place; ♥ shows on hover */}
        <div className={`mn-art ${lyr || list ? 'lyr' : ''}`}>
          <Stage />
          {!lyr && !list && (
            <div className={`art-tools flat-group ${fav || groupIds.length ? 'keep' : ''}`}>
              <GroupButton id={w.id} groupIds={groupIds} />
              <FavButton id={w.id} on={fav} />
            </div>
          )}
          {lyrEx.mounted && (
            <div className={`mn-art-lyrics tinted ${lyrEx.leaving ? 'leaving' : ''}`} style={lyricsTheme(colour)}>
              <SubBar />
              <Lyrics />
            </div>
          )}
          {listEx.mounted && (
            <div className={`mn-art-lyrics mn-art-tracks tinted ${listEx.leaving ? 'leaving' : ''}`} style={lyricsTheme(colour)}>
              <TrackList w={w} />
            </div>
          )}
        </div>

        <div className="mn-meta">
          <div className="mn-titles">
            {/* above the title: the track's number and its version ("트랙 1 · SE 포함") */}
            <div className="mn-no">{[trackLabel(w, now.groupKey), seLabel(g?.versions.find((v) => v.id === now.trackId)?.se)].filter(Boolean).join(' · ')}</div>
            {/* no work name under it: it's in the header (작품에서 재생 중 · 작품) */}
            <div className="mn-title">{g?.title}</div>
          </div>
        </div>

        {/* the player's "bottom bar": under the line, a click anywhere that isn't a
            control closes 지금 재생 (like the bottom bar does on other screens) */}
        <div
          className="mn-bar"
          title="지금 재생 닫기"
          onClick={(e) => (e.target as HTMLElement).closest('button, input, a, .cat-wrap, .dropdown, .volume') || collapse()}
        >
          <div className="mn-seek">
            <SeekBar />
          </div>
          <Transport />
          <Utility lyr={lyr} setLyr={setLyr} />
        </div>

      </div>

      {editEx.mounted && (
        <Sheet title="자막 편집" fade leaving={editEx.leaving} foot={<EditorFoot />} onClose={() => useStore.setState({ editing: false })}>
          <SubEditor sheet />
        </Sheet>
      )}
    </div>
  )
}
