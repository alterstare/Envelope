// Library in the DB: saving scan results, the work list, a work's tracks with
// the version to play, listening progress, and the Halftone-style collection
// features (즐겨찾기, 별점, 그룹).
import type { Db } from '../db'
import { namesMap, needsTranslation } from '../names/translate'
import type {
  Bookmark,
  Edition,
  FormatPref,
  Group,
  SePref,
  Settings,
  SubFile,
  TrackGroup,
  TrackVersion,
  WorkDetail,
  WorkLang,
  WorkSummary, SubLang, WorkContent, WorkAge, WorkExtra, ScanSuspect } from '../../shared/types'
import type { KnownProbes, ScannedWork } from './scan'
import { tidyTitle } from './scan'
import { naturalCompare } from '../names/normalize'
import { SPLIT_MARK } from '../../shared/split'

// A track counts as heard once the position is this close to its end (s).
export const FINISHED_MARGIN = 10

// ---- saving scans ----

// The folder's own work and the works split out of it ("<folder>|<code>").
export function knownProbes(db: Db, workPath: string): KnownProbes {
  const rows = db
    .prepare(
      `SELECT t.path, t.size, t.mtime, t.duration, t.bitrate FROM tracks t JOIN works w ON w.id = t.work_id
       WHERE w.path = ? OR substr(w.path, 1, ?) = ?`
    )
    .all(workPath, workPath.length + 1, workPath + SPLIT_MARK) as { path: string; size: number; mtime: number; duration: number | null; bitrate: number | null }[]
  return new Map(rows.map((r) => [r.path, r]))
}

// 빠른 스캔: the saved works of a folder (its own and those split out of it)
// when their tracks are exactly these files — else null (rescan it).
export function unchangedWorks(db: Db, dir: string, files: string[]): string[] | null {
  const works = db
    .prepare('SELECT id, path, extra_json FROM works WHERE path = ? OR substr(path, 1, ?) = ?')
    .all(dir, dir.length + 1, dir + SPLIT_MARK) as { id: number; path: string; extra_json: string | null }[]
  // audio pointed to by hand (스캔 점검) is outside this listing: read again
  if (!works.length || works.some((w) => w.extra_json)) return null
  const tracks = db
    .prepare(`SELECT path, size, duration FROM tracks WHERE work_id IN (${works.map(() => '?').join(',')})`)
    .all(...works.map((w) => w.id)) as { path: string; size: number; duration: number | null }[]
  if (tracks.length !== files.length) return null
  // Size 0 / a negative length = read through a NAS stat gone wrong (before
  // scan.ts fileStat): read the work again.
  if (tracks.some((t) => t.size <= 0 || (t.duration !== null && t.duration <= 0))) return null
  const have = new Set(tracks.map((t) => t.path))
  return files.every((f) => have.has(f)) ? works.map((w) => w.path) : null
}

// Insert or refresh a work; its tracks are replaced (progress, favorite, stars
// and groups are kept).
export function saveWork(db: Db, root: string, w: ScannedWork, now = Date.now()): number {
  return db.transaction(() => {
    const row = db.prepare('SELECT id FROM works WHERE path = ?').get(w.path) as { id: number } | undefined
    let id: number
    if (row) {
      id = row.id
      db.prepare(
        `UPDATE works SET root = ?, code = ?, title = ?, cover_path = ?, images_json = ?, mojibake = ?, scanned_at = ? WHERE id = ?`
      ).run(root, w.code, w.title, w.cover, JSON.stringify(w.images), w.mojibake ? 1 : 0, now, id)
      db.prepare('DELETE FROM tracks WHERE work_id = ?').run(id)
    } else {
      id = Number(
        db
          .prepare(
            `INSERT INTO works (path, root, code, title, cover_path, images_json, mojibake, added_at, scanned_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(w.path, root, w.code, w.title, w.cover, JSON.stringify(w.images), w.mojibake ? 1 : 0, w.addedAt ?? now, now).lastInsertRowid
      )
    }
    const ins = db.prepare(
      `INSERT INTO tracks (work_id, path, title, ext, kind, role, edition, edition_key, se, format_dir, group_key, sort,
                           duration, bitrate, size, mtime, mojibake, rel_dir, subs_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    // A file another work had (a folder just split into works by code, or
    // back) moves to this one.
    const take = db.prepare('DELETE FROM tracks WHERE path = ? AND work_id != ?')
    for (const t of w.tracks) {
      take.run(t.path, id)
      ins.run(id, t.path, t.title, t.ext, t.kind, t.role, t.edition, t.editionKey, t.se, t.formatDir, t.groupKey, t.sort,
        t.duration, t.bitrate, t.size, t.mtime, t.mojibake ? 1 : 0, t.relDir, JSON.stringify(t.subs))
    }
    return id
  })()
}

// Paths of the works saved under these library folders.
export function workPathsUnder(db: Db, roots: string[]): string[] {
  if (!roots.length) return []
  const rows = db.prepare(`SELECT path FROM works WHERE root IN (${roots.map(() => '?').join(',')})`).all(...roots) as { path: string }[]
  return rows.map((r) => r.path)
}

// Drop works that are gone: under a scanned root but not found again, or
// under a root no longer in the library.
export function pruneWorks(db: Db, roots: string[], found: Set<string>): number {
  let n = 0
  for (const w of db.prepare('SELECT id, path, root FROM works').all() as { id: number; path: string; root: string }[]) {
    if (!roots.includes(w.root) || !found.has(w.path)) {
      db.prepare('DELETE FROM works WHERE id = ?').run(w.id)
      n++
    }
  }
  return n
}

// ---- version choice ----

const LOSSLESS = new Set(['.wav', '.flac'])

export function chooseVersion(vs: TrackVersion[], se: SePref, format: FormatPref): TrackVersion {
  const seRank = (v: TrackVersion): number => (v.se === se ? 0 : v.se === 'unknown' ? 1 : 2)
  const fmtRank = (v: TrackVersion): number => (LOSSLESS.has(v.ext) === (format === 'lossless') ? 0 : 1)
  return [...vs].sort(
    (a, b) => seRank(a) - seRank(b) || fmtRank(a) - fmtRank(b) || (b.bitrate ?? 0) - (a.bitrate ?? 0) || naturalCompare(a.path, b.path)
  )[0]
}

// Which language a title is written in (Korean: more Hangul than kana) —
// for choosing names, NOT what the release is: a Japanese work's folder is
// often named in Korean.
export function titleLang(title: string): 'ja' | 'ko' {
  const hangul = (title.match(/[가-힣]/g) ?? []).length
  const kana = (title.match(/[぀-ヿ]/g) ?? []).length
  return hangul > kana ? 'ko' : 'ja'
}

// What the release is: 【한국어 자막판】 / 한국어 음성 in the folder or DLsite
// title, else what DLsite says about the code, else the Japanese original.
export function workLang(w: { title: string; dl_title?: string | null; dl_lang?: string | null }): WorkLang {
  const titles = `${w.title} ${w.dl_title ?? ''}`
  if (/한국어\s*음성/.test(titles)) return 'ko-voice'
  if (/한국어\s*자막/.test(titles)) return 'ko-sub'
  return w.dl_lang === 'ko-sub' || w.dl_lang === 'ko-voice' ? w.dl_lang : 'ja'
}

// The title shown: DLsite's when chosen, or when the folder name is only the
// work code (nothing else to show).
export function shownTitle(w: { title: string; code: string | null; dl_title: string | null }, s: Settings): string {
  if (w.dl_title && (s.titleSource === 'dlsite' || !w.title || w.title === w.code)) return w.dl_title
  return w.title
}

// Which cover a work uses: its own choice (파일 정리 › 썸네일), else the setting.
export const coverSourceOf = (w: { cover_pref?: string | null }, s: Settings): 'folder' | 'dlsite' =>
  w.cover_pref === 'dlsite' || w.cover_pref === 'folder' ? w.cover_pref : s.coverSource

// The cover chosen automatically: DLsite's when chosen (or when the folder has
// no picture), else the folder's.
export function autoCover(w: { cover_path: string | null; dl_cover: string | null; cover_pref?: string | null }, s: Settings): string | null {
  return (coverSourceOf(w, s) === 'dlsite' && w.dl_cover) || w.cover_path || w.dl_cover
}

// Pictures a work's cover can be (표지 고르기): the folder's cover and
// pictures, then the DLsite cover.
export function coverCandidates(w: { cover_path: string | null; dl_cover: string | null; images_json?: string }): string[] {
  const all = [w.cover_path, ...(JSON.parse(w.images_json ?? '[]') as string[]), w.dl_cover].filter((x): x is string => !!x)
  return [...new Set(all)]
}

// The user's pick while it is still one of the work's pictures.
export function pickedCover(w: { cover_path: string | null; dl_cover: string | null; images_json?: string; cover_pick?: string | null }): string | null {
  return w.cover_pick && coverCandidates(w).includes(w.cover_pick) ? w.cover_pick : null
}

// The cover shown: the user's pick, else the automatic one.
export function shownCover(
  w: { cover_path: string | null; dl_cover: string | null; cover_pref?: string | null; images_json?: string; cover_pick?: string | null },
  s: Settings
): string | null {
  return pickedCover(w) ?? autoCover(w, s)
}

// ---- reading ----

interface TrackRow {
  id: number
  work_id: number
  path: string
  title: string
  ext: string
  kind: 'audio' | 'video'
  role: 'main' | 'extra' | 'sample'
  edition: string
  edition_key: string
  se: 'on' | 'off' | 'unknown'
  format_dir: string
  group_key: string
  sort: number
  duration: number | null
  bitrate: number | null
  rel_dir: string
  subs_json: string
}

interface WorkRow {
  id: number
  path: string
  code: string | null
  title: string
  cover_path: string | null
  images_json: string
  mojibake: number
  added_at: number
  last_played_at: number | null
  last_group: string | null
  se_pref: SePref | null
  edition: string | null
  favorite: number
  rank: number
  dl_title: string | null
  dl_circle: string | null
  dl_voices: string | null
  dl_tags: string | null
  dl_lang: string | null
  content_json: string | null
  play_count: number
  dl_age: string | null
  dl_cover: string | null
  cover_pref: string | null
  cover_pick: string | null
  dl_at: number | null
}

// Subtitles kept in the program are listed as "envsub:<lang>:<audio path>",
// before the files next to the audio (they win when both have a language).
export const APP_SUB = 'envsub:'
export const appSubPath = (lang: string, trackPath: string): string => `${APP_SUB}${lang}:${trackPath}`
export function parseAppSubPath(p: string): { lang: SubLang; trackPath: string } | null {
  if (!p.startsWith(APP_SUB)) return null
  const rest = p.slice(APP_SUB.length)
  const at = rest.indexOf(':')
  return at < 0 ? null : { lang: rest.slice(0, at) as SubLang, trackPath: rest.slice(at + 1) }
}
// The voice's language (언어 분류 › 음성): 한국어 음성 as workLang, other
// languages from the folder / DLsite title, else Japanese.
export function voiceLang(w: { title: string; dl_title?: string | null; dl_lang?: string | null }): string {
  if (workLang(w) === 'ko-voice') return 'ko'
  const titles = `${w.title} ${w.dl_title ?? ''}`
  if (/中文音声|中国語音声|中文配音|중국어\s*음성|chinese\s*(voice|dub)/i.test(titles)) return 'zh'
  if (/英語音声|영어\s*음성|english\s*(voice|dub)/i.test(titles)) return 'en'
  return 'ja'
}

// 언어 분류: what the scan found in the folder, plus the program's own
// subtitles ([자체 생성] unless the folder has that language too).
function contentOf(w: WorkRow, appLangs: Set<string> | undefined): WorkContent {
  const c = (w.content_json ? JSON.parse(w.content_json) : {}) as Partial<WorkContent>
  const subs = { ...c.subs }
  for (const l of appLangs ?? []) if (l !== 'other' && !subs[l]) subs[l] = 'app'
  return { scripts: c.scripts ?? [], subs, voice: voiceLang(w) }
}
function appLangsOf(db: Db, id?: number): Map<number, Set<string>> {
  const rows = db
    .prepare(`SELECT DISTINCT t.work_id AS id, a.lang FROM app_subs a JOIN tracks t ON t.path = a.track_path${id === undefined ? '' : ' WHERE t.work_id = ?'}`)
    .all(...(id === undefined ? [] : [id])) as { id: number; lang: string }[]
  const out = new Map<number, Set<string>>()
  for (const r of rows) out.set(r.id, (out.get(r.id) ?? new Set()).add(r.lang))
  return out
}
const ageOf = (w: WorkRow): WorkAge => (w.dl_age === 'r18' || w.dl_age === 'general' ? w.dl_age : null)

function withAppSubs(db: Db, rows: TrackRow[]): TrackRow[] {
  const all = db.prepare('SELECT track_path, lang FROM app_subs').all() as { track_path: string; lang: string }[]
  if (!all.length) return rows
  const by = new Map<string, string[]>()
  for (const r of all) by.set(r.track_path, [...(by.get(r.track_path) ?? []), r.lang])
  return rows.map((t) => {
    const langs = by.get(t.path)
    if (!langs) return t
    const own = langs.map((lang) => ({ path: appSubPath(lang, t.path), lang }))
    return { ...t, subs_json: JSON.stringify([...own, ...(JSON.parse(t.subs_json) as SubFile[])]) }
  })
}

const toVersion = (t: TrackRow): TrackVersion => ({
  id: t.id,
  path: t.path,
  title: t.title,
  ext: t.ext,
  kind: t.kind,
  se: t.se,
  formatDir: t.format_dir,
  relDir: t.rel_dir,
  bitrate: t.bitrate,
  duration: t.duration,
  subs: JSON.parse(t.subs_json) as SubFile[]
})

function editionsOf(tracks: TrackRow[]): Edition[] {
  const m = new Map<string, string>()
  for (const t of tracks) if (t.role === 'main' && !m.has(t.edition_key)) m.set(t.edition_key, t.edition || '기본')
  if (m.size <= 1) return []
  return [...m].map(([key, label]) => ({ key, label })).sort((a, b) => naturalCompare(a.label, b.label))
}

type Progress = Map<string, { position: number; duration: number | null }>

function buildGroups(
  w: WorkRow,
  tracks: TrackRow[],
  progress: Progress,
  offsets: Map<string, number>,
  s: Settings,
  names?: Map<string, string>
): { groups: TrackGroup[]; editions: Edition[]; edition: string } {
  const editions = editionsOf(tracks)
  const edition = editions.length ? (editions.some((e) => e.key === w.edition) ? w.edition! : editions[0].key) : ''
  const sePref = w.se_pref ?? s.sePref
  const byGroup = new Map<string, TrackRow[]>()
  for (const t of tracks) {
    if (t.role === 'main' && editions.length && t.edition_key !== edition) continue
    const g = byGroup.get(t.group_key)
    if (g) g.push(t)
    else byGroup.set(t.group_key, [t])
  }
  const roleOrder = { main: 0, extra: 1, sample: 2 }
  const groups = [...byGroup.entries()]
    .sort(([, a], [, b]) => roleOrder[a[0].role] - roleOrder[b[0].role] || a[0].sort - b[0].sort)
    .map(([key, rows]): TrackGroup => {
      const versions = rows.map(toVersion)
      const chosen0 = chooseVersion(versions, sePref, s.formatPref)
      const original = chosen0.title
      if (names) for (const v of versions) v.title = names.get(v.path) ?? v.title
      const chosen = chosen0
      const duration = chosen.duration ?? versions.find((v) => v.duration)?.duration ?? null
      const p = progress.get(key)
      const d = p?.duration ?? duration
      return {
        key,
        title: chosen.title,
        role: rows[0].role,
        versions,
        chosen: chosen.id,
        position: p?.position ?? 0,
        duration,
        finished: !!p && !!d && p.position >= d - FINISHED_MARGIN,
        subOffset: offsets.get(key) ?? 0,
        originalTitle: chosen.title !== original ? original : undefined
      }
    })
  return { groups, editions, edition }
}

function byWork<T extends { work_id: number }>(rows: T[]): Map<number, T[]> {
  const out = new Map<number, T[]>()
  for (const r of rows) {
    const l = out.get(r.work_id)
    if (l) l.push(r)
    else out.set(r.work_id, [r])
  }
  return out
}

function progressOf(db: Db, workId?: number): Map<number, Progress> {
  const rows = (
    workId === undefined
      ? db.prepare('SELECT work_id, group_key, position, duration FROM progress').all()
      : db.prepare('SELECT work_id, group_key, position, duration FROM progress WHERE work_id = ?').all(workId)
  ) as { work_id: number; group_key: string; position: number; duration: number | null }[]
  const out = new Map<number, Progress>()
  for (const [id, rs] of byWork(rows)) out.set(id, new Map(rs.map((r) => [r.group_key, { position: r.position, duration: r.duration }])))
  return out
}

function offsetsOf(db: Db, workId?: number): Map<number, Map<string, number>> {
  const rows = (
    workId === undefined
      ? db.prepare('SELECT work_id, group_key, sub_offset FROM track_prefs').all()
      : db.prepare('SELECT work_id, group_key, sub_offset FROM track_prefs WHERE work_id = ?').all(workId)
  ) as { work_id: number; group_key: string; sub_offset: number }[]
  const out = new Map<number, Map<string, number>>()
  for (const [id, rs] of byWork(rows)) out.set(id, new Map(rs.map((r) => [r.group_key, r.sub_offset])))
  return out
}

// 지금 재생: the picture last shown with each track (group key → path)
function trackImagesOf(db: Db, workId?: number): Map<number, Map<string, string>> {
  const rows = (
    workId === undefined
      ? db.prepare('SELECT work_id, group_key, image FROM track_prefs WHERE image IS NOT NULL').all()
      : db.prepare('SELECT work_id, group_key, image FROM track_prefs WHERE image IS NOT NULL AND work_id = ?').all(workId)
  ) as { work_id: number; group_key: string; image: string }[]
  const out = new Map<number, Map<string, string>>()
  for (const [id, rs] of byWork(rows)) out.set(id, new Map(rs.map((r) => [r.group_key, r.image])))
  return out
}

export function setTrackImage(db: Db, workId: number, groupKey: string, image: string | null): void {
  db.prepare(
    `INSERT INTO track_prefs (work_id, group_key, image) VALUES (?, ?, ?)
     ON CONFLICT(work_id, group_key) DO UPDATE SET image = excluded.image`
  ).run(workId, groupKey, image)
}

function groupIdsOf(db: Db, workId?: number): Map<number, number[]> {
  const rows = (
    workId === undefined
      ? db.prepare('SELECT work_id, group_id FROM work_groups').all()
      : db.prepare('SELECT work_id, group_id FROM work_groups WHERE work_id = ?').all(workId)
  ) as { work_id: number; group_id: number }[]
  const out = new Map<number, number[]>()
  for (const [id, rs] of byWork(rows)) out.set(id, rs.map((r) => r.group_id))
  return out
}

// 이름 표시 › 번역한 이름: the translations by path (else nothing)
function shownNames(db: Db, s: Settings): Map<string, string> | undefined {
  return s.nameDisplay === 'translated' ? namesMap(db) : undefined
}

// The title with 이름 표시 › 번역한 이름: the translation when there is one;
// else a folder title already in Korean beats a Japanese DLsite title.
function nameTitle(w: WorkRow, s: Settings, names: Map<string, string> | undefined): string {
  const t = names?.get(w.path)
  if (t) return t
  const shown = shownTitle(w, s)
  return names && shown !== w.title && titleLang(w.title) === 'ko' && titleLang(shown) === 'ja' ? w.title : shown
}

// What 이름 번역 translates for a work's title: with 제목 표시 › DLsite 제목,
// DLsite's Japanese title; else the folder title, or — when that is only the
// code (or has no Japanese) and isn't Korean — DLsite's.
export function titleToTranslate(w: { title: string; code: string | null; dl_title: string | null }, s?: Pick<Settings, 'titleSource'>): string {
  if (s?.titleSource === 'dlsite' && w.dl_title && needsTranslation(w.dl_title)) return w.dl_title
  if (needsTranslation(w.title) || titleLang(w.title) === 'ko') return w.title
  return w.dl_title && needsTranslation(w.dl_title) ? w.dl_title : w.title
}

// 무작위: one order per pick (kept while the list reloads), a new one each
// time 무작위 is chosen again
let shuffleSeed = (Math.random() * 2 ** 32) >>> 0
let lastSort: Settings['libSort'] | null = null
function shuffleKey(id: number): number {
  let h = (id ^ shuffleSeed) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  return (h ^ (h >>> 16)) >>> 0
}

export function listWorks(db: Db, s: Settings): WorkSummary[] {
  const works = db.prepare('SELECT * FROM works').all() as WorkRow[]
  const names = shownNames(db, s)
  const tracks = byWork(withAppSubs(db, db.prepare('SELECT * FROM tracks').all() as TrackRow[]))
  const progress = progressOf(db)
  const offsets = offsetsOf(db)
  const groupIds = groupIdsOf(db)
  const appLangs = appLangsOf(db)
  const out = works.map((w): WorkSummary => {
    const { groups } = buildGroups(w, tracks.get(w.id) ?? [], progress.get(w.id) ?? new Map(), offsets.get(w.id) ?? new Map(), s)
    const main = groups.filter((g) => g.role === 'main')
    const known = main.filter((g) => g.duration)
    return {
      id: w.id,
      path: w.path,
      code: w.code,
      title: nameTitle(w, s, names),
      cover: shownCover(w, s),
      tracks: main.length,
      duration: known.length ? known.reduce((n, g) => n + g.duration!, 0) : null,
      played: main.filter((g) => g.position > 0).length,
      finished: main.filter((g) => g.finished).length,
      addedAt: w.added_at,
      lastPlayedAt: w.last_played_at,
      mojibake: !!w.mojibake,
      favorite: !!w.favorite,
      rank: w.rank,
      plays: w.play_count,
      groupIds: groupIds.get(w.id) ?? [],
      lang: workLang(w),
      subtitled: main.filter((g) => g.versions.some((v) => v.subs.length)).length,
      folderTitle: w.title,
      circle: w.dl_circle,
      voices: w.dl_voices ? (JSON.parse(w.dl_voices) as string[]) : [],
      tags: w.dl_tags ? (JSON.parse(w.dl_tags) as { ko: string; ja: string }[]) : [],
      content: contentOf(w, appLangs.get(w.id)),
      age: ageOf(w),
      dlFetched: w.dl_at !== null,
      covers: {
        folder: w.cover_path,
        dlsite: w.dl_cover,
        pref: w.cover_pref === 'folder' || w.cover_pref === 'dlsite' ? w.cover_pref : null
      }
    }
  })
  // ascending; 내림차순 reverses
  const by: Record<Settings['libSort'], (a: WorkSummary, b: WorkSummary) => number> = {
    recent: (a, b) => (a.lastPlayedAt ?? 0) - (b.lastPlayedAt ?? 0) || a.addedAt - b.addedAt,
    added: (a, b) => a.addedAt - b.addedAt,
    title: (a, b) => naturalCompare(a.title, b.title),
    code: (a, b) => naturalCompare(a.code ?? '~', b.code ?? '~'),
    length: (a, b) => (a.duration ?? 0) - (b.duration ?? 0),
    rank: (a, b) => a.rank - b.rank || naturalCompare(b.title, a.title),
    plays: (a, b) => a.plays - b.plays || (a.lastPlayedAt ?? 0) - (b.lastPlayedAt ?? 0),
    random: (a, b) => shuffleKey(a.id) - shuffleKey(b.id)
  }
  if (s.libSort === 'random' && lastSort !== 'random') shuffleSeed = (Math.random() * 2 ** 32) >>> 0
  lastSort = s.libSort
  out.sort(by[s.libSort] ?? by.recent)
  return s.libDir === 'desc' ? out.reverse() : out
}

// Stage pictures: the folder's, with the DLsite cover first when chosen (or
// alone when the folder has none).
function imagesOf(w: WorkRow, s: Settings): string[] {
  const own = JSON.parse(w.images_json) as string[]
  if (!w.dl_cover) return own
  return coverSourceOf(w, s) === 'dlsite' || !own.length ? [w.dl_cover, ...own] : own
}

export function workDetail(db: Db, id: number, s: Settings): WorkDetail | null {
  const w = db.prepare('SELECT * FROM works WHERE id = ?').get(id) as WorkRow | undefined
  if (!w) return null
  const tracks = withAppSubs(db, db.prepare('SELECT * FROM tracks WHERE work_id = ?').all(id) as TrackRow[])
  const names = shownNames(db, s)
  const { groups, editions, edition } = buildGroups(w, tracks, progressOf(db, id).get(id) ?? new Map(), offsetsOf(db, id).get(id) ?? new Map(), s, names)
  const trackImages = trackImagesOf(db, id).get(id)
  for (const g of groups) g.image = trackImages?.get(g.key) ?? null
  return {
    id: w.id,
    path: w.path,
    code: w.code,
    title: nameTitle(w, s, names),
    cover: shownCover(w, s),
    images: imagesOf(w, s),
    editions,
    edition,
    sePref: w.se_pref ?? s.sePref,
    hasSeChoice: groups.some((g) => g.versions.some((v) => v.se === 'on') && g.versions.some((v) => v.se === 'off')),
    groups,
    lastGroup: w.last_group,
    mojibake: !!w.mojibake,
    favorite: !!w.favorite,
    rank: w.rank,
    groupIds: groupIdsOf(db, id).get(id) ?? [],
    lang: workLang(w),
    folderTitle: w.title,
    dlTitle: w.dl_title,
    circle: w.dl_circle,
    voices: w.dl_voices ? (JSON.parse(w.dl_voices) as string[]) : [],
    tags: w.dl_tags ? (JSON.parse(w.dl_tags) as { ko: string; ja: string }[]) : [],
    content: contentOf(w, appLangsOf(db, w.id).get(w.id)),
    age: ageOf(w),
    bookmarks: listBookmarks(db, id, groups.map((g) => g.key))
  }
}

export function setWorkPrefs(db: Db, id: number, p: { sePref?: SePref; edition?: string }): void {
  if (p.sePref !== undefined) db.prepare('UPDATE works SET se_pref = ? WHERE id = ?').run(p.sePref, id)
  if (p.edition !== undefined) db.prepare('UPDATE works SET edition = ? WHERE id = ?').run(p.edition, id)
}

export interface ProgressUpdate {
  workId: number
  groupKey: string
  position: number
  trackId?: number // the file playing: its duration is filled in when unknown
  duration?: number
}

export function saveProgress(db: Db, p: ProgressUpdate, now = Date.now()): void {
  db.transaction(() => {
    db.prepare(
      `INSERT INTO progress (work_id, group_key, position, duration, played_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(work_id, group_key) DO UPDATE SET position = excluded.position,
         duration = COALESCE(excluded.duration, progress.duration), played_at = excluded.played_at`
    ).run(p.workId, p.groupKey, p.position, p.duration ?? null, now)
    db.prepare('UPDATE works SET last_played_at = ?, last_group = ? WHERE id = ?').run(now, p.groupKey, p.workId)
    if (p.trackId !== undefined && p.duration)
      db.prepare('UPDATE tracks SET duration = ? WHERE id = ? AND (duration IS NULL OR duration <= 0)').run(p.duration, p.trackId)
  })()
}

// 처음부터: forget the listening progress of a work.
export function resetProgress(db: Db, workId: number): void {
  db.prepare('DELETE FROM progress WHERE work_id = ?').run(workId)
  db.prepare('UPDATE works SET last_group = NULL WHERE id = ?').run(workId)
}

export function setSubOffset(db: Db, workId: number, groupKey: string, offset: number): void {
  db.prepare(
    `INSERT INTO track_prefs (work_id, group_key, sub_offset) VALUES (?, ?, ?)
     ON CONFLICT(work_id, group_key) DO UPDATE SET sub_offset = excluded.sub_offset`
  ).run(workId, groupKey, offset)
}

// ---- 북마크 ----

// In the order of the work's tracks (`order` = group keys), then by time.
export function listBookmarks(db: Db, workId: number, order: string[] = []): Bookmark[] {
  const rows = db
    .prepare('SELECT id, work_id AS workId, group_key AS groupKey, position, name, created_at AS createdAt FROM bookmarks WHERE work_id = ?')
    .all(workId) as Bookmark[]
  const at = (k: string): number => (order.indexOf(k) < 0 ? order.length : order.indexOf(k))
  return rows.sort((a, b) => at(a.groupKey) - at(b.groupKey) || a.position - b.position)
}

export function addBookmark(db: Db, workId: number, groupKey: string, position: number, name: string): number {
  const n = name.trim() || '북마크'
  return Number(
    db
      .prepare('INSERT INTO bookmarks (work_id, group_key, position, name, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(workId, groupKey, Math.max(0, position), n, Date.now()).lastInsertRowid
  )
}

export function renameBookmark(db: Db, id: number, name: string): void {
  db.prepare('UPDATE bookmarks SET name = ? WHERE id = ?').run(name.trim() || '북마크', id)
}

export function deleteBookmark(db: Db, id: number): void {
  db.prepare('DELETE FROM bookmarks WHERE id = ?').run(id)
}

// ---- 즐겨찾기 · 별점 · 그룹 ----

export function setFavorite(db: Db, ids: number[], on: boolean): void {
  const st = db.prepare('UPDATE works SET favorite = ? WHERE id = ?')
  db.transaction(() => ids.forEach((id) => st.run(on ? 1 : 0, id)))()
}

// 감상 횟수: one more listen of the work
export function countPlay(db: Db, id: number): number {
  db.prepare('UPDATE works SET play_count = play_count + 1 WHERE id = ?').run(id)
  return (db.prepare('SELECT play_count AS n FROM works WHERE id = ?').get(id) as { n: number } | undefined)?.n ?? 0
}

export function setRank(db: Db, ids: number[], rank: number): void {
  const st = db.prepare('UPDATE works SET rank = ? WHERE id = ?')
  const r = Math.max(0, Math.min(5, Math.round(rank)))
  db.transaction(() => ids.forEach((id) => st.run(r, id)))()
}

export function listGroups(db: Db): Group[] {
  return db
    .prepare(
      `SELECT g.id, g.name, (SELECT COUNT(*) FROM work_groups wg WHERE wg.group_id = g.id) AS count
       FROM groups g ORDER BY g.name COLLATE NOCASE`
    )
    .all() as Group[]
}

export function createGroup(db: Db, name: string, ids: number[] = []): number {
  const n = name.trim()
  if (!n) throw new Error('그룹 이름을 입력하세요')
  const ex = db.prepare('SELECT id FROM groups WHERE name = ?').get(n) as { id: number } | undefined
  const id = ex?.id ?? Number(db.prepare('INSERT INTO groups (name, created_at) VALUES (?, ?)').run(n, Date.now()).lastInsertRowid)
  setGroupMembership(db, ids, id, true)
  return id
}

export function renameGroup(db: Db, id: number, name: string): void {
  const n = name.trim()
  if (!n) throw new Error('그룹 이름을 입력하세요')
  db.prepare('UPDATE groups SET name = ? WHERE id = ?').run(n, id)
}

export function deleteGroup(db: Db, id: number): void {
  db.prepare('DELETE FROM groups WHERE id = ?').run(id)
}

export function setGroupMembership(db: Db, ids: number[], groupId: number, on: boolean): void {
  const st = on
    ? db.prepare('INSERT OR IGNORE INTO work_groups (work_id, group_id) VALUES (?, ?)')
    : db.prepare('DELETE FROM work_groups WHERE work_id = ? AND group_id = ?')
  db.transaction(() => ids.forEach((id) => st.run(id, groupId)))()
}

// ---- subtitles ----

export function trackById(db: Db, id: number): { id: number; work_id: number; path: string; subs_json: string } | undefined {
  return db.prepare('SELECT id, work_id, path, subs_json FROM tracks WHERE id = ?').get(id) as
    | { id: number; work_id: number; path: string; subs_json: string }
    | undefined
}

// A subtitle file written next to a track becomes one of its subtitles.
export function addTrackSub(db: Db, trackId: number, sub: SubFile): void {
  const t = trackById(db, trackId)
  if (!t) return
  const subs = (JSON.parse(t.subs_json) as SubFile[]).filter((x) => x.path !== sub.path)
  db.prepare('UPDATE tracks SET subs_json = ? WHERE id = ?').run(JSON.stringify([sub, ...subs]), trackId)
}

export function removeTrackSub(db: Db, path: string): void {
  for (const t of db.prepare("SELECT id, subs_json FROM tracks WHERE subs_json LIKE '%' || ? || '%'").all(JSON.stringify(path).slice(1, -1)) as {
    id: number
    subs_json: string
  }[]) {
    const subs = (JSON.parse(t.subs_json) as SubFile[]).filter((x) => x.path !== path)
    db.prepare('UPDATE tracks SET subs_json = ? WHERE id = ?').run(JSON.stringify(subs), t.id)
  }
}

// ---- 모바일 정보 파일 (core/mobile.ts) ----

export interface MobileWorkRow {
  id: number
  path: string
  root: string
  code: string | null
  title: string // shown
  folderTitle: string
  dlTitle: string | null
  cover: string | null // shown cover (absolute)
  coverPick: string | null // the user's pick (absolute), if any
  autoCover: string | null // the cover chosen automatically (absolute)
  images: string[]
  addedAt: number
  circle: string | null
  voices: string[]
  tags: { ko: string; ja: string }[]
  content: WorkContent
  age: WorkAge
  lang: WorkLang
  mojibake: boolean
  sePref: SePref | null
  edition: string | null
  favorite: boolean
  rank: number
  plays: number
  lastPlayedAt: number | null
  lastGroup: string | null
  groups: string[]
  progress: Record<string, { position: number; duration: number | null; at: number }>
  offsets: Record<string, number>
  trackImages: Record<string, string> // group key → picture last shown with it (absolute)
  bookmarks: { groupKey: string; position: number; name: string; createdAt: number }[]
  tracks: {
    id: number
    path: string
    title: string
    ext: string
    kind: 'audio' | 'video'
    role: 'main' | 'extra' | 'sample'
    edition: string
    editionKey: string
    se: 'on' | 'off' | 'unknown'
    formatDir: string
    groupKey: string
    sort: number
    duration: number | null
    bitrate: number | null
    relDir: string
    subs: SubFile[]
  }[]
}

// Every work under a library folder with all its tracks (every edition and
// version) and what the user did with it — what Envelope 모바일 needs.
export function mobileWorkRows(db: Db, s: Settings, root: string): MobileWorkRow[] {
  const works = db.prepare('SELECT * FROM works WHERE root = ?').all(root) as (WorkRow & { root: string })[]
  if (!works.length) return []
  const names = shownNames(db, s)
  const tracks = byWork(withAppSubs(db, db.prepare('SELECT t.* FROM tracks t JOIN works w ON w.id = t.work_id WHERE w.root = ?').all(root) as TrackRow[]))
  const progress = new Map<number, Record<string, { position: number; duration: number | null; at: number }>>()
  for (const r of db.prepare('SELECT work_id, group_key, position, duration, played_at FROM progress').all() as {
    work_id: number
    group_key: string
    position: number
    duration: number | null
    played_at: number
  }[]) {
    const m = progress.get(r.work_id) ?? {}
    m[r.group_key] = { position: r.position, duration: r.duration, at: r.played_at }
    progress.set(r.work_id, m)
  }
  const offsets = offsetsOf(db)
  const trackImages = trackImagesOf(db)
  const groupNames = new Map((db.prepare('SELECT id, name FROM groups').all() as { id: number; name: string }[]).map((g) => [g.id, g.name]))
  const groupIds = groupIdsOf(db)
  const appLangs = appLangsOf(db)
  const marks = new Map<number, MobileWorkRow['bookmarks']>()
  for (const b of db.prepare('SELECT work_id, group_key, position, name, created_at FROM bookmarks ORDER BY position').all() as {
    work_id: number
    group_key: string
    position: number
    name: string
    created_at: number
  }[]) {
    const l = marks.get(b.work_id) ?? []
    l.push({ groupKey: b.group_key, position: b.position, name: b.name, createdAt: b.created_at })
    marks.set(b.work_id, l)
  }
  return works.map((w) => ({
    id: w.id,
    path: w.path,
    root: w.root,
    code: w.code,
    title: nameTitle(w, s, names),
    folderTitle: w.title,
    dlTitle: w.dl_title,
    cover: shownCover(w, s),
    coverPick: pickedCover(w),
    autoCover: autoCover(w, s),
    images: JSON.parse(w.images_json) as string[],
    addedAt: w.added_at,
    circle: w.dl_circle,
    voices: w.dl_voices ? (JSON.parse(w.dl_voices) as string[]) : [],
    tags: w.dl_tags ? (JSON.parse(w.dl_tags) as { ko: string; ja: string }[]) : [],
    content: contentOf(w, appLangs.get(w.id)),
    age: ageOf(w),
    lang: workLang(w),
    mojibake: !!w.mojibake,
    sePref: w.se_pref,
    edition: w.edition,
    favorite: !!w.favorite,
    rank: w.rank,
    plays: w.play_count,
    lastPlayedAt: w.last_played_at,
    lastGroup: w.last_group,
    groups: (groupIds.get(w.id) ?? []).map((g) => groupNames.get(g)).filter((x): x is string => !!x),
    progress: progress.get(w.id) ?? {},
    offsets: Object.fromEntries(offsets.get(w.id) ?? new Map()),
    trackImages: Object.fromEntries(trackImages.get(w.id) ?? new Map()),
    bookmarks: marks.get(w.id) ?? [],
    tracks: (tracks.get(w.id) ?? []).map((t) => ({
      id: t.id,
      path: t.path,
      title: names?.get(t.path) ?? t.title,
      ext: t.ext,
      kind: t.kind,
      role: t.role,
      edition: t.edition,
      editionKey: t.edition_key,
      se: t.se,
      formatDir: t.format_dir,
      groupKey: t.group_key,
      sort: t.sort,
      duration: t.duration,
      bitrate: t.bitrate,
      relDir: t.rel_dir,
      subs: JSON.parse(t.subs_json) as SubFile[]
    }))
  }))
}

// ---- 스캔 점검 ----

// Audio the user pointed the work at by hand (null = none).
export function workExtra(db: Db, path: string): WorkExtra | null {
  const r = db.prepare('SELECT extra_json FROM works WHERE path = ?').get(path) as { extra_json: string | null } | undefined
  return r?.extra_json ? (JSON.parse(r.extra_json) as WorkExtra) : null
}

export function setWorkExtra(db: Db, id: number, extra: WorkExtra | null): void {
  const empty = !extra || (!extra.dirs.length && !extra.files.length)
  db.prepare('UPDATE works SET extra_json = ? WHERE id = ?').run(empty ? null : JSON.stringify(extra), id)
}

export function setScanOk(db: Db, ids: number[], ok: boolean): void {
  const up = db.prepare('UPDATE works SET scan_ok = ? WHERE id = ?')
  db.transaction(() => ids.forEach((id) => up.run(ok ? 1 : 0, id)))()
}

export function markRechecked(db: Db, ids: number[], now = Date.now()): void {
  const up = db.prepare('UPDATE works SET rechecked_at = ? WHERE id = ?')
  db.transaction(() => ids.forEach((id) => up.run(now, id)))()
}

// Lengths measured by the player (formats the header probe can't read, or
// a probe gone wrong) for the tracks the check listed.
export function setDurations(db: Db, list: { id: number; duration: number }[]): void {
  // only lengths the check asked for (none read, or far off the track's other versions)
  const up = db.prepare('UPDATE tracks SET duration = ? WHERE id = ?')
  db.transaction(() => list.forEach((t) => t.duration > 0 && isFinite(t.duration) && up.run(t.duration, t.id)))()
}

// Works that may have been scanned wrong: no tracks, a track whose length
// couldn't be read, or main tracks shorter in all than `minutes`. Works the
// user marked 정상 come too (ok), to be listed apart. `archives` is filled
// in by the caller (it reads the folder).
export function scanSuspects(db: Db, minutes: number): ScanSuspect[] {
  const works = db.prepare('SELECT id, title, path, extra_json, scan_ok, rechecked_at FROM works').all() as {
    id: number
    title: string
    path: string
    extra_json: string | null
    scan_ok: number
    rechecked_at: number | null
  }[]
  const rows = db.prepare('SELECT id, work_id, path, role, group_key, duration FROM tracks').all() as {
    id: number
    work_id: number
    path: string
    role: string
    group_key: string
    duration: number | null
  }[]
  const byWork = new Map<number, typeof rows>()
  for (const t of rows) byWork.set(t.work_id, [...(byWork.get(t.work_id) ?? []), t])
  const out: ScanSuspect[] = []
  for (const w of works) {
    const all = byWork.get(w.id) ?? []
    const main = all.some((t) => t.role === 'main') ? all.filter((t) => t.role === 'main') : all
    const known = (d: number | null): d is number => d !== null && d > 0
    // the longest version of each track (SE 있음 / 없음, wav / mp3 …)
    const longest = new Map<string, number>()
    for (const t of all) if (known(t.duration)) longest.set(t.group_key, Math.max(longest.get(t.group_key) ?? 0, t.duration))
    // a version far shorter than another version of the same track was read
    // wrong too (a NAS stat gave it another file's size)
    const off = (t: (typeof all)[number]): boolean => !known(t.duration) || t.duration < (longest.get(t.group_key) ?? 0) * 0.5
    const unknown = all.filter(off).map((t) => ({ id: t.id, path: t.path }))
    const duration = [...new Set(main.map((t) => t.group_key))].reduce((n, k) => n + (longest.get(k) ?? 0), 0)
    if (all.length && !unknown.length && duration >= minutes * 60) continue
    out.push({
      id: w.id,
      title: w.title,
      path: w.path,
      tracks: all.length,
      duration,
      unknown,
      archives: 0,
      extra: w.extra_json ? (JSON.parse(w.extra_json) as WorkExtra) : null,
      ok: !!w.scan_ok,
      rechecked: w.rechecked_at !== null
    })
  }
  return out.sort((a, b) => naturalCompare(a.path, b.path))
}

// Folders works were pointed to by hand: scans don't take them as works.
export function claimedDirs(db: Db): string[] {
  const rows = db.prepare('SELECT extra_json FROM works WHERE extra_json IS NOT NULL').all() as { extra_json: string }[]
  return rows.flatMap((r) => (JSON.parse(r.extra_json) as WorkExtra).dirs)
}

// Titles saved before tidyTitle took codes out with their brackets
// ("[] 제목"): tidied when the library opens (quick scans skip unchanged works).
export function tidySavedTitles(db: Db): number {
  const rows = db.prepare('SELECT id, title FROM works').all() as { id: number; title: string }[]
  const up = db.prepare('UPDATE works SET title = ? WHERE id = ?')
  let n = 0
  db.transaction(() => {
    for (const r of rows) {
      const t = tidyTitle(r.title)
      if (t && t !== r.title) {
        up.run(t, r.id)
        n++
      }
    }
  })()
  return n
}
