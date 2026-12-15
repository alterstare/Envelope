// 이름 번역: a work's title and track names go to the translator together (one
// context: character names and terms stay consistent). Work codes and track
// numbers are cut off first and put back, so only words are translated.
// Results live in the `names` table by path — shown instead of the original
// when the user picks it; files change only through the rename tool.
import type { Db } from '../db'
import type { GlossaryEntry, Translator } from '../translate'
import { TRANSLATE, translateLines } from '../translate'

// "RJ01234567 ", "01_", "1.", "0-1.", "トラック１_", "Track 2 ", "Tr03-" …
const PREFIX = /^(?:(?:RJ|VJ|BJ)\d{6,8}[\s_\-]*|[0-9０-９]+(?:[-.][0-9０-９]+)*[._\-)）\s]+|(?:トラック|track|tr\.?)\s*[0-9０-９]+[._\-\s]*)/i

export function splitName(name: string): { prefix: string; body: string } {
  let prefix = ''
  let rest = name
  for (let m = rest.match(PREFIX); m && m[0]; m = rest.match(PREFIX)) {
    prefix += m[0]
    rest = rest.slice(m[0].length)
  }
  return { prefix, body: rest }
}

const hasJapanese = (s: string): boolean => /[぀-ヿ㐀-鿿]/.test(s)

// A name worth translating: Japanese left after the code / track number.
export const needsTranslation = (name: string): boolean => hasJapanese(splitName(name).body)

export interface NameItem {
  path: string
  name: string // repaired name without extension
}

// Translate the names (only those with Japanese in them) and store them —
// batch by batch, so a stop keeps what is done. With a local server
// (tr.parallel > 1) several batches go out at once.
export async function translateNames(
  db: Db,
  items: NameItem[],
  tr: Translator,
  glossary: GlossaryEntry[],
  signal?: AbortSignal,
  onProgress?: (done: number, total: number) => void,
  onWait?: (seconds: number) => void
): Promise<number> {
  const parts = items.map((it) => ({ ...it, ...splitName(it.name) })).filter((p) => p.body.trim() && hasJapanese(p.body))
  const bodies = [...new Set(parts.map((p) => p.body))]
  if (!bodies.length) return 0
  const byBody = new Map<string, typeof parts>()
  for (const p of parts) byBody.set(p.body, [...(byBody.get(p.body) ?? []), p])
  const put = db.prepare(
    'INSERT INTO names (path, translated, engine, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(path) DO UPDATE SET translated = excluded.translated, engine = excluded.engine, updated_at = excluded.updated_at'
  )
  let n = 0
  const store = (got: string[], from: string[]): void =>
    db.transaction(() => {
      from.forEach((b, i) => {
        const t = got[i]?.trim()
        if (!t) return
        for (const p of byBody.get(b) ?? []) put.run(p.path, (p.prefix + t).trim(), tr.id, Date.now())
        n += byBody.get(b)?.length ?? 0
      })
    })()
  const size = tr.batch ?? (tr.llm ? TRANSLATE.batch : 50)
  const slices: string[][] = []
  for (let i = 0; i < bodies.length; i += size) slices.push(bodies.slice(i, i + size))
  const sent = slices.map(() => 0)
  const progress = (k: number, d: number): void => {
    sent[k] = d
    onProgress?.(sent.reduce((a, b) => a + b, 0), bodies.length)
  }
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < slices.length) {
      signal?.throwIfAborted()
      const k = next++
      try {
        store(await translateLines(slices[k], tr, { kind: 'name', glossary, signal, onWait }, (d) => progress(k, d)), slices[k])
      } catch (e) {
        next = slices.length // the others take no new batch
        throw e
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(tr.parallel ?? 1, slices.length) }, worker))
  return n
}

export function namesMap(db: Db): Map<string, string> {
  const rows = db.prepare('SELECT path, translated FROM names').all() as { path: string; translated: string }[]
  return new Map(rows.map((r) => [r.path, r.translated]))
}
