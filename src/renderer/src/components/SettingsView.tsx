// 설정. Edits stay in a draft until 저장 (Halftone's settings shell: 저장 /
// 취소 at the bottom, and leaving with unsaved edits asks first). Library
// folders, groups, engine / model downloads and the glossary are actions, not
// settings — they still happen at once.
import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import { useStore } from '../store'
import { embedded, hosted } from '../embed'
import type { AppInfo, Settings, SubMode } from '../../../shared/types'
import { DraftContext, changed } from './settingsDraft'
import { addLibraryFolder } from './Library'
import { under } from '../../../shared/roots'
import { AddIcon, BoltIcon, CheckIcon, CloseIcon, CloudDownloadIcon, DeleteIcon, EditIcon, FolderOpenIcon, ImageIcon, RefreshIcon } from './icons'
import { Confirm, Stepper } from './ui'
import ShortcutSettings from './ShortcutSettings'
import AutoSubSettings from './AutoSubSettings'

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="set-row">
      <div>
        <div className="set-label">{label}</div>
        {hint && <div className="hint set-hint">{hint}</div>}
      </div>
      <div className="set-ctl">{children}</div>
    </div>
  )
}

function Seg<T extends string | number>({ value, options, onChange }: { value: T | undefined; options: [T, string][]; onChange: (v: T) => void }): JSX.Element {
  return (
    <div className="flat-group">
      {options.map(([v, label]) => (
        <button key={String(v)} className={`mini ${value === v ? 'on' : ''}`} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  )
}

function Groups(): JSX.Element {
  const groups = useStore((s) => s.groups)
  const [editing, setEditing] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [del, setDel] = useState<number | null>(null)
  const st = useStore.getState
  const reload = async (): Promise<void> => {
    await st().loadGroups()
    await st().loadWorks()
  }
  return (
    <div className="dirs">
      {!groups.length && <div className="hint">아직 그룹이 없습니다. 작품의 그룹 버튼에서 만들 수 있습니다.</div>}
      {groups.map((g) => (
        <div key={g.id} className="dir">
          {editing === g.id ? (
            <>
              <input
                className="field grow"
                value={name}
                autoFocus
                onChange={(e) => setName(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Enter') {
                    await window.api.renameGroup(g.id, name)
                    setEditing(null)
                    await reload()
                  } else if (e.key === 'Escape') setEditing(null)
                }}
              />
              <button
                className="mini icon"
                title="이름 저장"
                onClick={async () => {
                  await window.api.renameGroup(g.id, name)
                  setEditing(null)
                  await reload()
                }}
              >
                <CheckIcon />
              </button>
              <button className="mini icon" title="취소" onClick={() => setEditing(null)}>
                <CloseIcon />
              </button>
            </>
          ) : (
            <>
              <span>
                {g.name} <span className="hint">작품 {g.count}</span>
              </span>
              <button className="mini icon" title="이름 바꾸기" onClick={() => (setEditing(g.id), setName(g.name))}>
                <EditIcon />
              </button>
              <button className="mini icon" title="그룹 삭제 (작품은 그대로)" onClick={() => setDel(g.id)}>
                <DeleteIcon />
              </button>
            </>
          )}
        </div>
      ))}
      {del !== null && (
        <Confirm
          danger
          title="그룹을 삭제할까요?"
          body="작품과 파일은 그대로이고 그룹 표시만 사라집니다."
          ok="삭제"
          onCancel={() => setDel(null)}
          onOk={async () => {
            await window.api.deleteGroup(del)
            setDel(null)
            await reload()
          }}
        />
      )}
    </div>
  )
}

export default function SettingsView(): JSX.Element | null {
  const saved = useStore((x) => x.settings)
  const scan = useStore((x) => x.scan)
  const pendingNav = useStore((x) => x.pendingNav)
  const [edits, setEdits] = useState<Partial<Settings>>({})
  const [info, setInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    void window.api.appInfo().then(setInfo)
  }, [])
  const st = useStore.getState
  const diff = saved ? changed(saved, edits) : {}
  const dirty = Object.keys(diff).length > 0
  // Unsaved edits → the store's navigation guard asks before leaving.
  useEffect(() => {
    st().setSettingsDirty(dirty)
  }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => st().setSettingsDirty(false), []) // eslint-disable-line react-hooks/exhaustive-deps
  // The theme is previewed while editing; on leaving, the saved one comes back.
  const theme = edits.theme ?? saved?.theme
  useEffect(() => {
    if (!hosted && theme) document.documentElement.dataset.theme = theme
  }, [theme])
  useEffect(
    () => () => {
      const t = st().settings?.theme
      if (!hosted && t) document.documentElement.dataset.theme = t
    },
    [] // eslint-disable-line react-hooks/exhaustive-deps
  )
  if (!saved) return null
  const s: Settings = { ...saved, ...edits }
  const save = (p: Partial<Settings>): Promise<void> => (setEdits((e) => ({ ...e, ...p })), Promise.resolve())

  // Write the edits, then reload what depends on them.
  const persist = async (): Promise<void> => {
    await st().saveSettings(diff)
    setEdits({})
    st().setSettingsDirty(false)
    if ('titleSource' in diff || 'coverSource' in diff || 'nameDisplay' in diff) {
      await st().loadWorks()
      if ('nameDisplay' in diff) await st().refreshWork()
    }
  }
  const leave = async (keep: boolean): Promise<void> => {
    const nav = st().pendingNav
    if (keep) await persist()
    else {
      setEdits({})
      st().setSettingsDirty(false)
    }
    st().clearPendingNav()
    nav?.()
  }
  const scanning = scan && (scan.state === 'running' || scan.state === 'queued')

  // A folder with works asks first: its works leave with their history.
  const [removing, setRemoving] = useState<{ dir: string; works: number } | null>(null)
  // 즐겨찾기 폴더: set / changed / taken off = an action (saved and scanned at once)
  const setFavDir = async (dir: string | null): Promise<void> => {
    setFavOff(null)
    const r = await window.api.setFavoritesDir(dir)
    await st().loadSettings()
    await st().loadWorks()
    st().showToast(r)
  }
  const [favOff, setFavOff] = useState<{ dir: string | null; works: number } | null>(null)
  // a favorites folder outside the library folders is read as one of them:
  // changing it drops its works (with their history) like removing a folder
  const askFavDir = async (dir: string | null): Promise<void> => {
    const cur = saved.favoritesDir
    const own = cur && !saved.libraryDirs.some((d) => under(cur, d)) ? await window.api.libraryDirWorks(cur) : 0
    if (own) setFavOff({ dir, works: own })
    else void setFavDir(dir)
  }
  const askRemove = async (d: string): Promise<void> => {
    const works = await window.api.libraryDirWorks(d)
    if (works) setRemoving({ dir: d, works })
    else void removeDir(d)
  }
  const removeDir = async (d: string): Promise<void> => {
    setRemoving(null)
    const r = await window.api.removeLibraryDir(d)
    await st().loadSettings()
    await st().loadWorks()
    st().showToast(r)
  }

  return (
    <DraftContext.Provider value={{ s, set: (p) => void save(p) }}>
      <div className="settings">
        <h1>설정</h1>
        <section>
          <h3>라이브러리</h3>
          <div className="dirs">
            {s.libraryDirs.map((d) => (
              <div key={d} className="dir">
                <FolderOpenIcon />
                <span className="selectable">{d}</span>
                <button className="mini icon" title="목록에서 빼기 (파일은 그대로)" onClick={() => void askRemove(d)}>
                  <DeleteIcon />
                </button>
              </div>
            ))}
            <div className="flat-group">
              <button className="mini" onClick={() => void addLibraryFolder()}>
                <AddIcon /> 폴더 추가
              </button>
              <button
                className="mini"
                disabled={!!scanning || !s.libraryDirs.length}
                onClick={async () => {
                  const r = await window.api.scan()
                  st().showToast(r)
                  void st().loadWorks()
                }}
              >
                <RefreshIcon /> {scanning ? `스캔 중 ${scan.total ? `${scan.done} / ${scan.total}` : ''}` : '다시 스캔'}
              </button>
              <button
                className="mini"
                disabled={!!scanning || !s.libraryDirs.length}
                title="새로 생긴 파일 · 지운 파일이 있는 작품만 다시 읽습니다(그대로인 작품은 건너뜀)"
                onClick={async () => {
                  const r = await window.api.scan(true)
                  st().showToast(r)
                  void st().loadWorks()
                }}
              >
                <BoltIcon /> 빠른 스캔
              </button>
              <button
                className="mini"
                title="저장해 둔 표지 썸네일을 지우고, 화면에 보일 때 다시 만듭니다"
                onClick={async () => {
                  const r = await window.api.clearThumbnails()
                  st().showToast(r)
                  void st().loadWorks()
                }}
              >
                <ImageIcon /> 썸네일 다시 만들기
              </button>
            </div>
          </div>
          <Row
            label="즐겨찾기 폴더"
            hint={
              s.favoritesDir ??
              '즐겨찾기한 작품을 모아 둘 폴더입니다. 라이브러리 폴더처럼 읽고, 이 폴더에 직접 넣은 작품은 다음 스캔 때 즐겨찾기에 추가됩니다. Envelope 모바일에서도 보려면 라이브러리 폴더 안의 폴더를 고르세요.'
            }
          >
            <div className="flat-group">
              <button
                className="mini"
                onClick={async () => {
                  const d = await window.api.pickFolder()
                  if (d && d !== saved.favoritesDir) void askFavDir(d)
                }}
              >
                <FolderOpenIcon /> {s.favoritesDir ? '바꾸기' : '폴더 고르기'}
              </button>
              {s.favoritesDir && (
                <button className="mini icon" title="즐겨찾기 폴더 빼기 (파일은 그대로)" onClick={() => void askFavDir(null)}>
                  <DeleteIcon />
                </button>
              )}
            </div>
          </Row>
          <Row
            label="즐겨찾기하면 폴더로 이동"
            hint="하트를 누르면 작품 폴더를 즐겨찾기 폴더로 옮기고, 해제하면 원래 위치로 되돌립니다. 끄면 폴더는 그대로 두고 하트만 바뀝니다. Envelope 모바일에서 누른 하트도 같습니다."
          >
            <Seg
              value={s.favoriteMoveToFolder ? 'on' : 'off'}
              options={[['on', '켜기'], ['off', '끄기']]}
              onChange={(v) => void save({ favoriteMoveToFolder: v === 'on' })}
            />
          </Row>
        </section>
        <section>
          <h3>모바일 공유</h3>
          <Row
            label="Envelope 모바일과 공유"
            hint="켜면 라이브러리 폴더마다 .envelope 폴더에 작품 정보(복구 · 번역한 이름, DLsite 정보, 표지, 프로그램 안의 자막)와 즐겨찾기 · 평점 · 그룹 · 이어 듣기 · 북마크 · 자막 싱크를 남기고, 휴대폰에서 바꾼 것을 받아 반영합니다. NAS의 라이브러리 폴더를 휴대폰에서 열면 같은 기록을 씁니다. 작품 파일은 바꾸지 않습니다."
          >
            <Seg value={s.mobileShare ? 'on' : 'off'} options={[['on', '켜기'], ['off', '끄기']]} onChange={(v) => void save({ mobileShare: v === 'on' })} />
          </Row>
        </section>
        <section>
          <h3>작품 정보</h3>
          <Row label="제목 표시" hint="DLsite 제목은 작품 코드로 가져옵니다. 폴더 이름이 작품 코드뿐인 작품은 스캔할 때 자동으로 가져옵니다.">
            <Seg
              value={s.titleSource}
              options={[
                ['folder', '폴더 이름'],
                ['dlsite', 'DLsite 제목']
              ]}
              onChange={(v) => void save({ titleSource: v })}
            />
          </Row>
          <Row label="표지" hint="DLsite 표지는 앱 데이터 폴더에 저장하고, 작품 폴더는 바꾸지 않습니다. 그림이 없는 작품은 항상 DLsite 표지를 씁니다.">
            <Seg
              value={s.coverSource}
              options={[
                ['folder', '폴더 이미지'],
                ['dlsite', 'DLsite 표지']
              ]}
              onChange={(v) => void save({ coverSource: v })}
            />
          </Row>
          <Row label="이름 표시" hint="번역한 이름은 작품 화면의 이름 번역 버튼으로 만듭니다. 파일 이름은 바꾸지 않습니다(바꾸려면 파일 정리 › 이름 바꾸기).">
            <Seg
              value={s.nameDisplay}
              options={[
                ['original', '원래 이름'],
                ['translated', '번역한 이름']
              ]}
              onChange={(v) => void save({ nameDisplay: v })}
            />
          </Row>
          <Row
            label="원래 이름 기록"
            hint="처음 스캔했을 때의 일본어 이름(깨진 이름은 복구한 일본어)과 일본어 자막을 프로그램 안에 기록해 두고, 폴더 변경 · 이름 번역 · 자막 생성 및 번역을 한 작품 폴더에는 envelope-original.json과 envelope-original.txt(이름과 일본어 대본을 글로 — 열어서 확인 가능)로도 남깁니다. 되돌리기: 파일 정리 › 이름 › 폴더 변경 › 기록한 원래 이름, 자막 › 프로그램 내 변경 › 기록한 일본어 자막 되살리기."
          >
            <Seg
              value={s.originalsInFolder ? 'on' : 'off'}
              options={[
                ['on', '작품 폴더에도 남기기'],
                ['off', '프로그램 안에만']
              ]}
              onChange={(v) => void save({ originalsInFolder: v === 'on' })}
            />
          </Row>
          <Row label="DLsite에서 가져오기" hint="아직 가져오지 않은 작품의 제목 · 서클 · 성우 · 표지를 가져옵니다 (1초에 한 작품).">
            <div className="flat-group">
              <button
                className="mini"
                onClick={async () => {
                  const r = await window.api.fetchDlsite(null)
                  st().showToast(r)
                  void st().loadWorks()
                }}
              >
                <CloudDownloadIcon /> 가져오기
              </button>
            </div>
          </Row>
        </section>
        <section>
          <h3>그룹</h3>
          <Groups />
        </section>
        <section>
          <h3>재생</h3>
          <Row label="기본 버전" hint="SE를 넣은 판과 뺀 판이 다 있을 때 먼저 고를 쪽입니다. 작품마다 바꿀 수 있습니다.">
            <Seg value={s.sePref} options={[['on', 'SE 포함'], ['off', 'SE 제외']]} onChange={(v) => void save({ sePref: v })} />
          </Row>
          <Row label="파일 형식" hint="같은 트랙이 여러 형식으로 있을 때 먼저 고를 쪽입니다.">
            <Seg value={s.formatPref} options={[['lossless', '무손실 (wav · flac)'], ['mp3', 'mp3']]} onChange={(v) => void save({ formatPref: v })} />
          </Row>
          <Row label="이어 듣기" hint="켜면 작품 · 트랙을 마지막으로 듣던 곳부터 재생합니다. 끄면 항상 첫 트랙의 처음부터 재생합니다(들은 위치 기록은 그대로 남습니다).">
            <Seg value={s.resume ? 'on' : 'off'} options={[['on', '켜기'], ['off', '끄기']]} onChange={(v) => void save({ resume: v === 'on' })} />
          </Row>
          <Row label="건너뛰기 간격" hint="초 단위입니다.">
            <Stepper value={s.seekStep ?? 5} min={1} max={60} step={5} onChange={(v) => void save({ seekStep: v })} />
          </Row>
        </section>
        <section>
          <h3>자막</h3>
          <Row label="표시" hint="원문(일본어)과 번역(한국어) 자막이 둘 다 있을 때 보여줄 줄입니다.">
            <Seg<SubMode>
              value={s.subMode}
              options={[
                ['both', '둘 다'],
                ['original', '원문'],
                ['translation', '번역'],
                ['off', '끄기']
              ]}
              onChange={(v) => void save({ subMode: v })}
            />
          </Row>
          <Row label="글자 크기">
            <Seg value={s.subSize} options={[[18, '작게'], [22, '보통'], [28, '크게'], [36, '아주 크게']]} onChange={(v) => void save({ subSize: v })} />
          </Row>
        </section>
        <AutoSubSettings />
        <section>
          <h3>화면</h3>
          {!embedded && (
            <Row label="테마">
              <Seg value={s.theme} options={[['light', '라이트'], ['dark', '다크']]} onChange={(v) => void save({ theme: v })} />
            </Row>
          )}
          <Row label="한 페이지 작품 수" hint="라이브러리 목록을 이 개수씩 나눠 페이지로 보여줍니다.">
            <Stepper value={s.pageSize ?? 50} min={1} step={10} onChange={(v) => void save({ pageSize: v })} />
          </Row>
          <Row label="LP 탭 위치" hint="열어 둔 작품이 LP로 쌓이는 막대의 위치입니다.">
            <Seg value={s.tabSide} options={[['left', '왼쪽'], ['right', '오른쪽']]} onChange={(v) => void save({ tabSide: v })} />
          </Row>
        </section>
        <section>
          <h3>단축키</h3>
          <ShortcutSettings />
        </section>
        <div className="settings-actions">
          <button className="btn" onClick={() => st().setView('library')}>
            취소
          </button>
          <button className="btn primary" onClick={async () => (await persist(), st().showToast({ ok: true, message: '저장되었습니다' }))}>
            저장
          </button>
        </div>
        {info && (
          <p className="hint selectable about">
            Env/ {info.version} · 데이터 구조 {info.schemaVersion} · {info.dataDir}
          </p>
        )}
        {favOff && (
          <Confirm
            title={favOff.dir ? '즐겨찾기 폴더를 바꿀까요?' : '즐겨찾기 폴더를 뺄까요?'}
            body={
              <>
                <span className="selectable">{saved.favoritesDir}</span>
                <br />이 폴더의 작품 {favOff.works}개도 목록에서 빠지고, 즐겨찾기 · 평점 · 이어 듣기 · 북마크 같은 기록도 함께 지워집니다. 파일은 그대로 둡니다.
              </>
            }
            ok={favOff.dir ? '바꾸기' : '빼기'}
            danger
            onOk={() => void setFavDir(favOff.dir)}
            onCancel={() => setFavOff(null)}
          />
        )}
        {removing && (
          <Confirm
            title="라이브러리 폴더를 뺄까요?"
            body={
              <>
                <span className="selectable">{removing.dir}</span>
                <br />이 폴더의 작품 {removing.works}개도 목록에서 빠지고, 즐겨찾기 · 평점 · 이어 듣기 · 북마크 같은 기록도 함께 지워집니다. 파일은 그대로 둡니다.
              </>
            }
            ok="빼기"
            danger
            onOk={() => void removeDir(removing.dir)}
            onCancel={() => setRemoving(null)}
          />
        )}
        {pendingNav && (
          <Confirm
            title="저장하지 않은 변경이 있습니다"
            body="설정을 저장하고 나갈까요?"
            ok="저장"
            alt="저장하지 않기"
            cancel="닫기"
            onOk={() => void leave(true)}
            onAlt={() => void leave(false)}
            onCancel={() => st().clearPendingNav()}
          />
        )}
      </div>
    </DraftContext.Provider>
  )
}
