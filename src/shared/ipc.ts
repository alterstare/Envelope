import type { AppInfo, CoverChoices, CoverItem, Cue, DupGroup, Group, SetAsideItem, HistoryEntry, ProgressEvent, RenameItem, SePref, Settings, SubLang, SubtitleText, ToolResult, UndoResult, WavItem, WorkDetail, WorkSummary, AutoSubOptions, EngineStatus, GlossaryEntry, ScriptPreview, ScriptSource, ScriptSubOptions, WhisperModelId, NameStatus, SubExportItem, CoverSaveItem, ScanSuspect, WorkExtra } from './types'

export const IPC = {
  appInfo: 'env:app:info',
  getSettings: 'env:settings:get',
  saveSettings: 'env:settings:save',
  progress: 'env:queue:progress',
  cancelJob: 'env:queue:cancel',
  pauseJobs: 'env:queue:pause',
  resumeJobs: 'env:queue:resume',
  cancelAllJobs: 'env:queue:cancelAll',
  pickFolder: 'env:dialog:pickFolder',
  addLibraryDir: 'env:library:addDir',
  removeLibraryDir: 'env:library:removeDir',
  setFavoritesDir: 'env:library:favoritesDir',
  libraryDirWorks: 'env:library:dirWorks',
  scan: 'env:library:scan',
  clearThumbs: 'env:library:clearThumbs',
  works: 'env:library:works',
  work: 'env:library:work',
  setWorkPrefs: 'env:library:workPrefs',
  saveProgress: 'env:library:progress',
  resetProgress: 'env:library:resetProgress',
  addBookmark: 'env:bookmark:add',
  renameBookmark: 'env:bookmark:rename',
  deleteBookmark: 'env:bookmark:delete',
  setFavorite: 'env:collect:favorite',
  setRank: 'env:collect:rank',
  countPlay: 'env:collect:count-play',
  groups: 'env:collect:groups',
  createGroup: 'env:collect:createGroup',
  renameGroup: 'env:collect:renameGroup',
  deleteGroup: 'env:collect:deleteGroup',
  setGroupMembership: 'env:collect:membership',
  readSubtitle: 'env:sub:read',
  saveSubtitle: 'env:sub:save',
  setSubOffset: 'env:sub:offset',
  planWav: 'env:tools:planWav',
  planSubExport: 'env:tools:planSubExport',
  runSubExport: 'env:tools:runSubExport',
  planCoverSave: 'env:tools:planCoverSave',
  restoreSubs: 'env:tools:restoreSubs',
  coverColour: 'env:media:coverColour',
  runCoverSave: 'env:tools:runCoverSave',
  runWav: 'env:tools:runWav',
  planCover: 'env:tools:planCover',
  runCover: 'env:tools:runCover',
  planRename: 'env:tools:planRename',
  runRename: 'env:tools:runRename',
  history: 'env:tools:history',
  duplicates: 'env:dups:list',
  notDuplicate: 'env:dups:notDup',
  planSetAside: 'env:dups:planSetAside',
  runSetAside: 'env:dups:runSetAside',
  scanCheck: 'env:check:list',
  recheckWorks: 'env:check:recheck',
  setDurations: 'env:check:durations',
  markRechecked: 'env:check:rechecked',
  setScanOk: 'env:check:ok',
  pickExtra: 'env:check:pick',
  setWorkExtra: 'env:check:extra',
  fetchDlsite: 'env:dlsite:fetch',
  libraryChanged: 'env:library:changed',
  showInFolder: 'env:file:show',
  openFolder: 'env:file:openFolder',
  undo: 'env:log:undo',
  redo: 'env:log:redo',
  toast: 'env:app:toast',
  navBack: 'env:nav:back',
  navForward: 'env:nav:forward',
  setCompact: 'env:window:compact',
  winControl: 'env:window:control', // minimize / maximize ⇄ restore / close
  setMini: 'env:window:mini', // 최소화 모드: the window shrinks to one bar
  setOnTop: 'env:window:onTop',
  windowState: 'env:window:state', // main → renderer
  volPop: 'env:window:volPop', // 최소화 모드 volume pop-up: show / leave / value / hide
  // inside Halftone: the separate big window asks the host app (bar / panel …)
  hostRequest: 'env:host:request',
  // the big window shows the panel's player: state down, commands up
  mirror: 'env:mirror', // panel → main
  mirrorIn: 'env:mirror:in', // main → big window
  remoteCmd: 'env:remote:cmd', // big window → main
  remoteCmdIn: 'env:remote:cmd:in', // main → panel
  volPopInput: 'env:window:volPopInput', // main → renderer: the pop-up's slider moved
  autoSub: 'env:autosub:run',
  engineStatus: 'env:asr:status',
  installEngine: 'env:asr:installEngine',
  installModel: 'env:asr:installModel',
  removeModel: 'env:asr:removeModel',
  importVulkanEngine: 'env:asr:importVulkan',
  testTranslator: 'env:translate:test',
  translateNames: 'env:translate:names',
  translateNamesOf: 'env:translate:namesOf',
  translateDlsiteTitle: 'env:translate:dlsiteTitle',
  nameStatus: 'env:translate:nameStatus',
  setCoverPref: 'env:library:coverPref',
  coverChoices: 'env:library:coverChoices',
  setCoverPick: 'env:library:coverPick',
  setTrackImage: 'env:library:trackImage',
  findScripts: 'env:script:find',
  pickScript: 'env:script:pick',
  previewScript: 'env:script:preview',
  scriptSub: 'env:script:run',
  getGlossary: 'env:glossary:get',
  setGlossary: 'env:glossary:set',
  importGlossary: 'env:glossary:import',
  decodeRequest: 'env:decode:request', // main → renderer: decode a track to 16 kHz
  decodeReply: 'env:decode:reply',
  updateStatus: 'env:update:status',
  checkUpdate: 'env:update:check',
  installUpdate: 'env:update:install',
  // embedding: the renderer asks whether the data folder is free (another app
  // may hold it) and starts background work once it shows
  status: 'env:status',
  retryLock: 'env:retryLock',
  start: 'env:start'
} as const

// Finished job summary (shown as a toast / status line).
// Inside Halftone the player lives in the panel frame (kept alive, even
// hidden); the separate big window and the bottom bar only show it. What the
// screen asks of the host app:
//   window = open the big window · panel = back to the right panel ·
//   bar = the bar at Halftone's bottom · close = close the player ·
//   lift = the bar needs this much room above it for a moment (volume)
export type HostRequest = { what: 'window' | 'panel' | 'bar' | 'close' } | { what: 'lift'; px: number }
export interface RemoteCommand {
  fn: string
  args: unknown[]
}

export type VolPopCommand =
  | { action: 'show'; rect: { x: number; y: number; w: number; h: number }; value: number; colors: Record<string, string> }
  | { action: 'leave' }
  | { action: 'value'; value: number }
  | { action: 'hide' }

export interface WindowState {
  maximized: boolean
  mini: boolean
  onTop: boolean
}

export interface JobSummary {
  ok: boolean
  message: string
}

export interface ProgressSave {
  workId: number
  groupKey: string
  position: number
  trackId?: number
  duration?: number
}

// What the renderer sees as `window.api`. Halftone provides the same shape
// when it embeds the Env screens.
export interface Api {
  appInfo: () => Promise<AppInfo>
  getSettings: () => Promise<Settings>
  saveSettings: (patch: Partial<Settings>) => Promise<Settings>
  onProgress: (cb: (e: ProgressEvent) => void) => () => void
  cancelJob: (id: number) => Promise<boolean>
  // 작업 모두 중지 (재개할 수 있게) / 재개 / 모두 취소
  pauseJobs: () => Promise<void>
  resumeJobs: () => Promise<void>
  cancelAllJobs: () => Promise<number>
  pickFolder: () => Promise<string | null>
  // library
  addLibraryDir: (path: string) => Promise<JobSummary> // adds, then scans
  removeLibraryDir: (path: string) => Promise<JobSummary>
  setFavoritesDir: (path: string | null) => Promise<JobSummary> // sets (null = none), then scans
  libraryDirWorks: (path: string) => Promise<number> // works removing the folder drops
  scan: (quick?: boolean) => Promise<JobSummary> // quick = 빠른 스캔 (only works whose files changed)
  clearThumbnails: () => Promise<JobSummary> // 썸네일 다시 만들기: drop the cache; remade when shown
  works: () => Promise<WorkSummary[]>
  work: (id: number) => Promise<WorkDetail | null>
  setWorkPrefs: (id: number, p: { sePref?: SePref; edition?: string }) => Promise<void>
  saveProgress: (p: ProgressSave) => Promise<void>
  resetProgress: (workId: number) => Promise<void> // 처음부터
  // 북마크
  addBookmark: (workId: number, groupKey: string, position: number, name: string) => Promise<number>
  renameBookmark: (id: number, name: string) => Promise<void>
  deleteBookmark: (id: number) => Promise<void>
  // 즐겨찾기 · 별점 · 그룹
  // moved = works whose folder went into / out of the 즐겨찾기 폴더; failed = folders that couldn't move
  setFavorite: (ids: number[], on: boolean) => Promise<{ moved: number[]; failed: number }>
  setRank: (ids: number[], rank: number) => Promise<void>
  countPlay: (id: number) => Promise<number> // 감상 횟수 +1 → the new count
  groups: () => Promise<Group[]>
  createGroup: (name: string, ids?: number[]) => Promise<number>
  renameGroup: (id: number, name: string) => Promise<void>
  deleteGroup: (id: number) => Promise<void>
  setGroupMembership: (ids: number[], groupId: number, on: boolean) => Promise<void>
  // 자막 (Phase 2)
  readSubtitle: (path: string) => Promise<SubtitleText>
  // conflict: another program's file has that name (call again with overwrite)
  saveSubtitle: (trackId: number, lang: SubLang, cues: Cue[], overwrite?: boolean) => Promise<{ path: string; conflict: boolean }>
  setSubOffset: (workId: number, groupKey: string, offset: number) => Promise<void>
  // 파일 정리 (Phase 3): plan (nothing changes) → run the kept items.
  // ids = works to look at, null = the whole library.
  planWav: (ids: number[] | null) => Promise<WavItem[]>
  // 파일 정리 › 폴더 변경: program subtitles / DLsite covers into the folders
  planSubExport: (ids: number[] | null) => Promise<SubExportItem[]>
  runSubExport: (items: SubExportItem[]) => Promise<ToolResult>
  planCoverSave: (ids: number[] | null) => Promise<CoverSaveItem[]>
  runCoverSave: (items: CoverSaveItem[]) => Promise<ToolResult>
  runWav: (items: WavItem[]) => Promise<ToolResult>
  planCover: (ids: number[] | null) => Promise<CoverItem[]>
  runCover: (items: CoverItem[]) => Promise<ToolResult>
  planRename: (ids: number[] | null, mode?: 'repair' | 'translate' | 'original') => Promise<RenameItem[]>
  // 원래 이름 기록: its Japanese subtitles back into the program
  restoreSubs: (ids: number[] | null) => Promise<ToolResult>
  runRename: (items: RenameItem[]) => Promise<ToolResult>
  history: () => Promise<HistoryEntry[]>
  // 중복 작품
  duplicates: () => Promise<DupGroup[]>
  notDuplicate: (key: string, ids: number[], label: string) => Promise<void>
  planSetAside: (ids: number[]) => Promise<SetAsideItem[]>
  runSetAside: (items: SetAsideItem[]) => Promise<ToolResult>
  // 스캔 점검: works that may have been scanned wrong, read again, lengths
  // the player measured, 정상 작품, audio pointed to by hand
  scanCheck: () => Promise<ScanSuspect[]>
  recheckWorks: (ids: number[]) => Promise<void>
  setDurations: (list: { id: number; duration: number }[]) => Promise<void>
  markRechecked: (ids: number[]) => Promise<void>
  setScanOk: (ids: number[], ok: boolean) => Promise<void>
  pickExtra: (workId: number, kind: 'dir' | 'files') => Promise<string[]> // [] = cancelled
  setWorkExtra: (workId: number, extra: WorkExtra | null) => Promise<ToolResult>
  // 작품 정보 from DLsite by work code (ids null = works not asked yet)
  fetchDlsite: (ids: number[] | null) => Promise<JobSummary>
  onLibraryChanged: (cb: () => void) => () => void
  showInFolder: (path: string) => Promise<void>
  openFolder: (path: string) => Promise<void> // a folder inside the library, opened itself
  mediaUrl: (path: string) => string // env-media:// for <audio>/<img>
  thumbUrl: (path: string) => string // small cached JPEG of an image
  coverColour: (path: string) => Promise<string | null> // a picture's main colour, "#rrggbb"
  undo: () => Promise<UndoResult>
  redo: () => Promise<UndoResult>
  onToast: (cb: (t: JobSummary) => void) => () => void
  // mouse side buttons (Windows app-command; standalone app only)
  onNavBack: (cb: () => void) => () => void
  onNavForward: (cb: () => void) => () => void
  // 작은 창 ⇄ 큰 창 (standalone window only)
  setCompact: (on: boolean) => Promise<void>
  // standalone window (no native title bar: the top bar draws the buttons)
  winControl: (action: 'minimize' | 'maximize' | 'close') => void
  setMini: (on: boolean) => Promise<void>
  setOnTop: (on: boolean) => Promise<void>
  onWindowState: (cb: (s: WindowState) => void) => () => void
  volPop: (c: VolPopCommand) => void
  // inside Halftone
  hostRequest: (r: HostRequest) => void
  mirror: (state: unknown) => void
  onMirror: (cb: (state: unknown) => void) => () => void
  remoteCmd: (c: RemoteCommand) => void
  onRemoteCmd: (cb: (c: RemoteCommand) => void) => () => void
  onVolPopInput: (cb: (v: number) => void) => () => void
  // 자동 자막 · 번역 (Phase 5)
  autoSub: (workId: number, opts: AutoSubOptions) => Promise<JobSummary>
  engineStatus: () => Promise<EngineStatus>
  installEngine: () => Promise<JobSummary>
  installModel: (m: WhisperModelId) => Promise<JobSummary>
  removeModel: (m: WhisperModelId) => Promise<void>
  importVulkanEngine: () => Promise<JobSummary> // pick a whisper-cli built with Vulkan
  testTranslator: () => Promise<JobSummary>
  translateNames: (workId: number) => Promise<JobSummary> // shown when 이름 표시 = 번역한 이름
  translateNamesOf: (workIds: number[], onlyMissing: boolean, foldersOnly?: boolean) => Promise<JobSummary> // one job per work
  translateDlsiteTitle: (workId: number) => Promise<JobSummary> // the title from DLsite's Japanese title (shown only)
  nameStatus: (workIds: number[] | null, foldersOnly?: boolean) => Promise<NameStatus[]>
  setCoverPref: (workIds: number[], pref: 'folder' | 'dlsite' | null) => Promise<void>
  // 표지: the pictures a work's cover can be, and the pick (null = automatic)
  coverChoices: (workId: number) => Promise<CoverChoices | null>
  setCoverPick: (workId: number, path: string | null) => Promise<void>
  // 지금 재생: the picture last shown with a track
  setTrackImage: (workId: number, groupKey: string, path: string | null) => Promise<void>
  // 대본 기반 자막 (Phase 6)
  findScripts: (workId: number) => Promise<ScriptSource[]>
  // 파일 고르기…: any txt / pdf / docx as the work's script (null = cancelled)
  pickScript: (workId: number) => Promise<ScriptSource | null>
  previewScript: (workId: number, sourceId: string) => Promise<ScriptPreview[]>
  scriptSub: (workId: number, opts: ScriptSubOptions) => Promise<JobSummary>
  getGlossary: (workId: number | null) => Promise<GlossaryEntry[]>
  setGlossary: (workId: number | null, entries: GlossaryEntry[]) => Promise<void>
  // 용어집 from a text document the user picks (null: cancelled)
  importGlossary: (workId: number | null) => Promise<ToolResult | null>
  // the main process asks the screen to decode audio (Web Audio)
  onDecodeRequest: (cb: (r: { id: number; url: string }) => void) => () => void
  decodeReply: (id: number, pcm: Int16Array | null, error?: string) => void
  // 자동 업데이트 (packaged standalone builds; GitHub Releases)
  onUpdateStatus: (cb: (s: UpdateStatus) => void) => () => void
  checkUpdate: () => Promise<UpdateStatus>
  installUpdate: () => void // quit + install the downloaded update
  // embedding (Halftone): is the shared data folder free? start background work.
  status: () => Promise<EnvStatus>
  retryLock: () => Promise<EnvStatus>
  start: () => Promise<void>
}

export interface UpdateStatus {
  state: 'idle' | 'dev' | 'checking' | 'none' | 'available' | 'downloading' | 'downloaded' | 'error'
  version?: string
  percent?: number
  error?: string
}

// The data folder is shared by the standalone app and Halftone; only one may
// use it at a time.
export interface EnvStatus {
  ready: boolean
  lockedBy?: string // app holding the data folder ("Envelope" / "Halftone")
  newerData?: boolean // the data was made by a newer Env → update this app
}

export const MEDIA_SCHEME = 'env-media'
