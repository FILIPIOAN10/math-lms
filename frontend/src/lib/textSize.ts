/**
 * Text size (Normal / Mare / Foarte mare), chosen in "Contul meu" next to the theme and kept in this browser only.
 * `data-text-size` on <html> scales the root font size (index.css), and with it everything sized in rem - Tailwind's
 * text, spacing and the formulas, which KaTeX sizes in em. public/theme-boot.js applies it before the app loads, so the
 * text does not jump; keep its key in step with TEXT_SIZE_KEY.
 */
export type TextSize = 'normal' | 'large' | 'xlarge'

export const TEXT_SIZE_KEY = 'mathlms-text-size'

export const TEXT_SIZES: TextSize[] = ['normal', 'large', 'xlarge']

/** The saved size; normal when there is none, it is not one of ours, or storage is blocked. */
export function readTextSize(): TextSize {
  try {
    const saved = localStorage.getItem(TEXT_SIZE_KEY)
    return TEXT_SIZES.includes(saved as TextSize) ? (saved as TextSize) : 'normal'
  } catch {
    return 'normal'
  }
}

export function saveTextSize(size: TextSize) {
  try {
    if (size === 'normal') localStorage.removeItem(TEXT_SIZE_KEY)
    else localStorage.setItem(TEXT_SIZE_KEY, size)
  } catch {
    // Private mode or blocked storage: the size still applies until the page is closed.
  }
}

export function applyTextSize(size: TextSize) {
  if (size === 'normal') document.documentElement.removeAttribute('data-text-size')
  else document.documentElement.setAttribute('data-text-size', size)
}

/** The user picked a size: remember it and show it now. */
export function chooseTextSize(size: TextSize) {
  saveTextSize(size)
  applyTextSize(size)
}

export function initTextSize() {
  applyTextSize(readTextSize())
}
