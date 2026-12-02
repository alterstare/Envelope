// The folders the library is read from: the 라이브러리 폴더 and the 즐겨찾기
// 폴더 when it isn't inside one of them. Plain string work (no node:path) so
// the renderer can use it too.
import type { Settings } from './types'

const norm = (p: string): string => p.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase()

// Same folder or under it (Windows paths, case-insensitive).
export function under(child: string, parent: string): boolean {
  const c = norm(child)
  const p = norm(parent)
  return c === p || c.startsWith(p + '\\')
}

export function libraryRoots(s: Pick<Settings, 'libraryDirs' | 'favoritesDir'>): string[] {
  const fav = s.favoritesDir
  return fav && !s.libraryDirs.some((d) => under(fav, d)) ? [...s.libraryDirs, fav] : s.libraryDirs
}
