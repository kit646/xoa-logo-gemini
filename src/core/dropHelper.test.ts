import { describe, expect, it } from 'vitest'
import { extractImageUrlsFromHtml } from './dropHelper'

describe('dropHelper', () => {
  it('extracts img src URLs from dragged HTML and decodes &amp;', () => {
    const html =
      '<div><img src="https://lh3.googleusercontent.com/abc?w=1024&amp;h=1024" alt="Gemini" /></div>'
    expect(extractImageUrlsFromHtml(html)).toEqual([
      'https://lh3.googleusercontent.com/abc?w=1024&h=1024',
    ])
  })

  it('extracts data:image URLs from dragged HTML', () => {
    const html = '<img src="data:image/png;base64,iVBORw0KGgo=">'
    expect(extractImageUrlsFromHtml(html)).toEqual(['data:image/png;base64,iVBORw0KGgo='])
  })
})
