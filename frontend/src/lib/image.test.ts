import { afterEach, describe, expect, it, vi } from 'vitest'
import { shrinkImage } from './image'

// jsdom has no image decoder: what matters here is that nothing unprocessed is ever sent as it came.
describe('shrinkImage', () => {
  it('refuses a type it cannot clean (HEIC, SVG, GIF...) instead of sending the original', async () => {
    const svg = new File(['<svg onload="x()"/>'], 'poza.svg', { type: 'image/svg+xml' })
    await expect(shrinkImage(svg)).rejects.toThrow(/JPG, PNG sau WebP/)
  })

  it('refuses a photo the browser cannot open instead of sending it raw (EXIF/GPS and all)', async () => {
    const broken = new File(['not really a jpeg'], 'poza.jpg', { type: 'image/jpeg' })
    await expect(shrinkImage(broken)).rejects.toThrow(/nu poate fi deschisă/)
  })
})

describe('shrinkImage size', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('draws a phone photo at 1800 px on its longer side, on an OffscreenCanvas, as a JPEG', async () => {
    const drawn: number[][] = []
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 3000, close: () => {} }))
    vi.stubGlobal('OffscreenCanvas', class {
      width: number
      height: number
      constructor(width: number, height: number) {
        this.width = width
        this.height = height
      }
      getContext() {
        return { drawImage: (_b: unknown, _x: number, _y: number, w: number, h: number) => drawn.push([w, h]) }
      }
      async convertToBlob({ type }: { type: string }) {
        return new Blob(['x'], { type })
      }
    })

    const out = await shrinkImage(new File(['x'], 'poza.heic.jpg', { type: 'image/jpeg' }))

    expect(drawn).toEqual([[1800, 1350]])
    expect(out.type).toBe('image/jpeg')
    expect(out.name).toBe('poza.heic.jpg')
  })
})
