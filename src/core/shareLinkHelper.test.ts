import { describe, expect, it } from 'vitest'
import { parseShareInput } from './shareLinkHelper'

describe('shareLinkHelper', () => {
  it('parses bare Gemini share code', () => {
    expect(parseShareInput('oCsGNGvBdFst')).toEqual({
      kind: 'gemini_share',
      code: 'oCsGNGvBdFst',
      shareUrl: 'https://share.gemini.google/oCsGNGvBdFst',
    })
  })

  it('parses share.gemini.google URL without scheme', () => {
    expect(parseShareInput('share.gemini.google/oCsGNGvBdFst')).toEqual({
      kind: 'gemini_share',
      code: 'oCsGNGvBdFst',
      shareUrl: 'https://share.gemini.google/oCsGNGvBdFst',
    })
  })

  it('parses direct image URL', () => {
    expect(parseShareInput('https://example.com/photo.png')).toEqual({
      kind: 'direct_url',
      url: 'https://example.com/photo.png',
    })
  })
})
