import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { EnvCore } from '../src/core'
import { cleanup, tempDir, tree, wav } from './helpers'

afterEach(cleanup)

describe('스캔 점검', () => {
  it('lists works with no tracks or too short, and joins a folder pointed to by hand', async () => {
    const root = tempDir()
    tree(root, {
      'RJ01000001 대본만/script.txt': Buffer.from('x'),
      'RJ01000001 대본만 (2)/01.wav': wav(2),
      'RJ01000002 짧음/01.wav': wav(3),
      'RJ01000003 긴 작품/01.wav': wav(400)
    })
    const core = new EnvCore(':memory:')
    core.saveSettings({ libraryDirs: [root], scanCheckMinutes: 5 })
    await core.runScan().done
    const byTitle = (t: string): number => core.works().find((w) => w.path === join(root, t))!.id
    const empty = byTitle('RJ01000001 대본만')
    const loose = byTitle('RJ01000001 대본만 (2)')

    let list = await core.scanCheck()
    expect(list.map((w) => w.path.slice(root.length + 1)).sort()).toEqual(['RJ01000001 대본만', 'RJ01000001 대본만 (2)', 'RJ01000002 짧음'])
    expect(list.find((w) => w.id === empty)!.tracks).toBe(0)

    // the library folder itself, or a file of another work: refused
    expect((await core.setWorkExtra(empty, { dirs: [root], files: [] })).ok).toBe(false)
    expect((await core.setWorkExtra(empty, { dirs: [], files: [join(root, 'RJ01000001 대본만 (2)', '01.wav')] })).ok).toBe(false)

    // the folder the scanner took as its own work joins this one
    const r = await core.setWorkExtra(empty, { dirs: [join(root, 'RJ01000001 대본만 (2)')], files: [] })
    expect(r.ok).toBe(true)
    expect(core.works().some((w) => w.id === loose)).toBe(false)
    expect(core.work(empty)!.groups.length).toBe(1)
    // a full and a quick scan keep it that way
    await core.runScan().done
    await core.runScan(false, true).done
    expect(core.works().some((w) => w.path === join(root, 'RJ01000001 대본만 (2)'))).toBe(false)
    expect(core.work(empty)!.groups.length).toBe(1)

    // short on purpose: 정상 작품
    const short = byTitle('RJ01000002 짧음')
    core.setScanOk([short], true)
    list = await core.scanCheck()
    expect(list.find((w) => w.id === short)!.ok).toBe(true)

    // 지정 해제: the folder is a work of its own again
    await core.setWorkExtra(empty, null)
    expect(core.works().some((w) => w.path === join(root, 'RJ01000001 대본만 (2)'))).toBe(true)
    expect(core.work(empty)!.groups.length).toBe(0)
  })

  it('takes lengths measured by the player only where none was read', async () => {
    const root = tempDir()
    tree(root, { 'RJ01000004 플락/01.flac': Buffer.alloc(100) })
    const core = new EnvCore(':memory:')
    core.saveSettings({ libraryDirs: [root] })
    await core.runScan().done
    const [s] = await core.scanCheck()
    expect(s.unknown.length).toBe(1)
    core.setDurations([{ id: s.unknown[0].id, duration: 600 }])
    expect(await core.scanCheck()).toEqual([])
  })
})
