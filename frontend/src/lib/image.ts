const MAX_INPUT_SIDE = 12_000
const MAX_INPUT_PIXELS = 24_000_000
const PAGE_UPLOAD_LIMIT = 4 * 1024 * 1024

function checkDimensions(width: number, height: number) {
  if (width < 1 || height < 1 || width > MAX_INPUT_SIDE || height > MAX_INPUT_SIDE
      || width * height > MAX_INPUT_PIXELS) {
    throw new Error('Imaginea are dimensiuni prea mari. Alege o poză mai mică.')
  }
}

/**
 * The longer side photos are sent at: handwriting and print stay clear, and a model bills a larger picture in more
 * image tokens without reading it any better.
 */
export const UPLOAD_SIDE = 1800

type DrawCanvas = HTMLCanvasElement | OffscreenCanvas
type DrawContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** An OffscreenCanvas where the browser has one (its encoding does not block), a plain canvas otherwise. */
function drawCanvas(width: number, height: number, failure: string): { canvas: DrawCanvas; context: DrawContext } {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (context) return { canvas, context }
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error(failure)
  return { canvas, context }
}

function canvasBlob(canvas: DrawCanvas, type: string, quality?: number): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type, quality })
  }
  return new Promise((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('Browserul nu a putut prelucra imaginea.')), type, quality)
  })
}

function jpegName(name: string, suffix = ''): string {
  return name.replace(/\.[^.]+$/, '') + suffix + '.jpg'
}

/**
 * Shrinks and re-encodes a photo before upload. Canvas encoding strips EXIF/GPS metadata even for small files; the
 * backend repeats the validation and sanitization, so an unsupported or undecodable original is never sent raw.
 */
export async function shrinkImage(file: File, maxSide = UPLOAD_SIDE, quality = 0.85): Promise<File> {
  const type = file.type.toLowerCase()
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(type)) {
    throw new Error('Alege o imagine JPG, PNG sau WebP.')
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Imaginea nu poate fi deschisă. Salveaz-o ca JPG sau PNG și încearcă din nou.')
  }
  try {
    checkDimensions(bitmap.width, bitmap.height)
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const { canvas, context } = drawCanvas(width, height, 'Browserul nu poate desena imaginea.')
    context.drawImage(bitmap, 0, 0, width, height)

    if (type === 'image/png') {
      const png = await canvasBlob(canvas, 'image/png')
      if (png.size <= PAGE_UPLOAD_LIMIT) {
        return new File([png], file.name.replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' })
      }
    }
    const jpeg = await canvasBlob(canvas, 'image/jpeg', quality)
    return new File([jpeg], jpegName(file.name), { type: 'image/jpeg' })
  } finally {
    bitmap.close()
  }
}

/**
 * The part of a photo inside `box` (fractions 0-1 of its width and height) as a clean JPEG. A failed crop raises a
 * visible error instead of falling back to uploading the unprocessed original.
 */
export async function cropImage(file: File, box: { x: number; y: number; w: number; h: number }, maxSide = UPLOAD_SIDE,
  quality = 0.9): Promise<File> {
  const type = file.type.toLowerCase()
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(type)) {
    throw new Error('Alege o imagine JPG, PNG sau WebP.')
  }
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Imaginea nu poate fi deschisă. Salveaz-o ca JPG sau PNG și încearcă din nou.')
  }
  try {
    checkDimensions(bitmap.width, bitmap.height)
    const x = Math.min(1, Math.max(0, box.x))
    const y = Math.min(1, Math.max(0, box.y))
    const w = Math.min(1 - x, Math.max(0, box.w))
    const h = Math.min(1 - y, Math.max(0, box.h))
    const sx = Math.round(x * bitmap.width)
    const sy = Math.round(y * bitmap.height)
    const sw = Math.max(1, Math.round(w * bitmap.width))
    const sh = Math.max(1, Math.round(h * bitmap.height))
    const scale = Math.min(1, maxSide / Math.max(sw, sh))
    const width = Math.max(1, Math.round(sw * scale))
    const height = Math.max(1, Math.round(sh * scale))
    const { canvas, context } = drawCanvas(width, height, 'Browserul nu poate desena decupajul.')
    context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height)
    const blob = await canvasBlob(canvas, 'image/jpeg', quality)
    return new File([blob], jpegName(file.name, '-barem'), { type: 'image/jpeg' })
  } finally {
    bitmap.close()
  }
}
