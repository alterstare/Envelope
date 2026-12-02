// 즐겨찾기 폴더: a heart moves the work folder in, unhearting moves it back,
// history stays with the work; a work found in the folder gets the heart.
import { existsSync } from 'fs'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { EnvCore } from '../src/core'
import { cleanup, mp3, tempDir, tree } from './helpers'

afterEach(cleanup)

describe('즐겨찾기 폴더', () => {
  it('moves the folder in and back, keeping the work and its history', async () => {
    const root = tempDir()
    const fav = tempDir() // outside the library folder: read like one
    tree(root, { 'RJ01234567 癒やし/01.mp3': mp3(1), 'RJ01234567 癒やし/02.mp3': mp3(1) })
    tree(fav, { 'RJ01234567 癒やし/01.mp3': mp3(2) }) // the name is taken there (another copy)
    const core = new EnvCore(':memory:')
    core.saveSettings({ libraryDirs: [root], favoritesDir: fav })
    await core.runScan().done
    const w = core.works().find((x) => x.path === join(root, 'RJ01234567 癒やし'))!
    const g = core.work(w.id)!.groups[0]
    core.saveProgress({ workId: w.id, groupKey: g.key, position: 0.5, duration: 1 })

    const r = await core.setFavorite([w.id], true)
    expect(r).toEqual({ moved: [w.id], failed: 0 })
    const moved = join(fav, 'RJ01234567 癒やし (2)')
    expect(existsSync(join(moved, '01.mp3'))).toBe(true)
    expect(existsSync(join(root, 'RJ01234567 癒やし'))).toBe(false)
    const d = core.work(w.id)!
    expect(d.path).toBe(moved)
    expect(d.favorite).toBe(true)
    expect(d.groups.find((x) => x.key === g.key)?.position).toBe(0.5)
    // a scan keeps it (the favorites folder is read too)
    await core.runScan().done
    expect(core.works().filter((x) => x.path === moved).map((x) => x.id)).toEqual([w.id])

    const back = await core.setFavorite([w.id], false)
    expect(back.moved).toEqual([w.id])
    expect(core.work(w.id)!.path).toBe(join(root, 'RJ01234567 癒やし'))
    expect(core.work(w.id)!.favorite).toBe(false)
    expect(existsSync(moved)).toBe(false)
  })

  it('leaves folders alone when moving is off or no folder is set, and hearts works found in it', async () => {
    const root = tempDir()
    const fav = join(root, '즐겨찾기') // inside the library folder
    tree(root, { 'A/01.mp3': mp3(1), '즐겨찾기/B/01.mp3': mp3(1) })
    const core = new EnvCore(':memory:')
    core.saveSettings({ libraryDirs: [root] })
    await core.runScan().done
    const a = core.works().find((x) => x.title === 'A')!
    expect(core.works().map((x) => x.title).sort()).toEqual(['A', '즐겨찾기']) // no favorites folder yet: one work
    expect((await core.setFavorite([a.id], true)).moved).toEqual([])
    expect(existsSync(join(root, 'A'))).toBe(true)

    core.saveSettings({ favoritesDir: fav, favoriteMoveToFolder: false })
    await core.setFavorite([a.id], false)
    expect((await core.setFavorite([a.id], true)).moved).toEqual([])
    expect(existsSync(join(root, 'A'))).toBe(true)

    // with the folder set it is read as a folder of works, not one work
    await core.runScan().done
    expect(core.works().map((x) => x.title).sort()).toEqual(['A', 'B'])
    tree(fav, { 'C/01.mp3': mp3(1) })
    await core.runScan().done
    expect(core.works().find((x) => x.title === 'C')!.favorite).toBe(true)
    expect(core.works().find((x) => x.title === 'B')!.favorite).toBe(true) // new path = new work
  })
})
