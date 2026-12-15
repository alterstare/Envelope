import { describe, expect, it } from 'vitest'
import { llmTranslator, sseContent, translateLines } from '../src/core/translate'
import { DEFAULT_SETTINGS } from '../src/core/settings'
import type { Translator } from '../src/core/translate'
import { namesMap, translateNames } from '../src/core/names/translate'
import { openDb } from '../src/core/db'

describe('번역 속도', () => {
  it('keeps the lines an answer has and asks only for the missing ones', async () => {
    const calls: string[][] = []
    const tr: Translator = {
      id: 'half',
      llm: true,
      // answers the first half of every request
      translate: async (lines) => (calls.push(lines), lines.map((l, i) => (i < Math.ceil(lines.length / 2) ? 'KO ' + l : '')))
    }
    const lines = Array.from({ length: 8 }, (_, i) => `行${i}`)
    const out = await translateLines(lines, tr, { kind: 'name', glossary: [] })
    expect(out).toEqual(lines.map((l) => 'KO ' + l))
    expect(calls.map((c) => c.length)).toEqual([8, 4, 2, 1])
  })

  it('sends name batches at once to a local server and stores each batch when done', async () => {
    const db = openDb(':memory:')
    let open = 0
    let most = 0
    const tr: Translator = {
      id: 'local',
      llm: true,
      batch: 2,
      parallel: 3,
      translate: async (lines) => {
        most = Math.max(most, ++open)
        await new Promise((r) => setTimeout(r, 10))
        open--
        if (lines.includes('名前6')) throw new Error('down')
        return lines.map((l) => 'KO ' + l)
      }
    }
    const items = Array.from({ length: 6 }, (_, i) => ({ path: `p${i}`, name: `名前${i}` }))
    expect(await translateNames(db, items, tr, [])).toBe(6)
    expect(most).toBe(3)
    expect(namesMap(db).get('p5')).toBe('KO 名前5')
    // a failure later on keeps the batches already done
    const more = [...items.map((x) => ({ ...x, path: 'q' + x.path })), { path: 'q6', name: '名前6' }]
    await expect(translateNames(db, more, { ...tr, parallel: 1 }, [])).rejects.toThrow('down')
    expect(namesMap(db).get('qp5')).toBe('KO 名前5')
  })

  it('streams from a local server and reads the pieces', async () => {
    const sse = ['data: {"choices":[{"delta":{"content":"[{\\"id\\":1,"}}]}', 'data: {"choices":[{"delta":{"content":"\\"ko\\":\\"안녕\\"}]"}}]}', 'data: [DONE]', ''].join('\n')
    expect(sseContent(sse)).toBe('[{"id":1,"ko":"안녕"}]')
    let body: Record<string, unknown> = {}
    const fetchFn = (async (_u: string, init: { body: string }) => ((body = JSON.parse(init.body)), new Response(sse))) as unknown as typeof fetch
    const tr = llmTranslator({ ...DEFAULT_SETTINGS, llmProvider: 'ollama', llmModel: 'qwen4' }, fetchFn)
    expect(await tr.translate(['こんにちは'], [], [], { kind: 'name', glossary: [] })).toEqual(['안녕'])
    expect(body.stream).toBe(true)
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: false })
    expect(tr.parallel).toBe(4)
  })

  it('says why a local server could not be reached', async () => {
    const fetchFn = (async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } })
    }) as unknown as typeof fetch
    const tr = llmTranslator({ ...DEFAULT_SETTINGS, llmProvider: 'ollama', ollamaBaseUrl: 'http://127.0.0.1:8080/v1' }, fetchFn)
    await expect(tr.translate(['あ'], [], [], { kind: 'name', glossary: [] })).rejects.toThrow('서버가 꺼져 있거나 주소 · 포트가 다릅니다')
  })
})
