import { describe, expect, it } from 'vitest'
import { tidyTitle, workTitle } from '../src/core/library/scan'

describe('작품 제목의 코드', () => {
  it('goes with the brackets around it', () => {
    expect(workTitle('[RJ01234567] 제목').title).toBe('제목')
    expect(workTitle('(RJ01234567)제목').title).toBe('제목')
    expect(workTitle('【RJ01234567】 제목 【한국어 자막판】').title).toBe('제목 【한국어 자막판】')
    expect(workTitle('제목 [RJ01234567]').title).toBe('제목')
    expect(workTitle('RJ01234567 RJ01234568 【한국어 자막판】 제목').title).toBe('【한국어 자막판】 제목')
    expect(workTitle('RJ01234567_제목').title).toBe('제목')
    expect(workTitle('[RJ01234567]').title).toBe('RJ01234567')
  })
  it('keeps a bracket that holds more than the code', () => {
    expect(workTitle('【RJ01234567 한국어】 제목').title).toBe('【한국어】 제목')
  })
  it('tidies titles saved with the brackets left', () => {
    expect(tidyTitle('[] 시로네코')).toBe('시로네코')
    expect(tidyTitle('[]거절을 못하는 야스다씨')).toBe('거절을 못하는 야스다씨')
    expect(tidyTitle('시로네코 (2)')).toBe('시로네코 (2)')
    expect(tidyTitle(tidyTitle('[] 제목'))).toBe('제목')
  })
})
