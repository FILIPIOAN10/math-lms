import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

type Figure = LazyExoticComponent<ComponentType>

/** A figure that does not load (no network, an old page after a deploy) is left out: the chapter reads without it. */
function figure(load: () => Promise<ComponentType>): Figure {
  return lazy(() => load().catch(() => () => null).then((component) => ({ default: component })))
}

/** The figures that move, by the code of the EN chapter they belong to; each is loaded only with its chapter. */
const FIGURES: Record<string, Figure[]> = {
  A11: [figure(() => import('@/components/figures/LinearFunction').then((m) => m.LinearFunction))],
  G3: [figure(() => import('@/components/figures/TriangleAngles').then((m) => m.TriangleAngles))],
  G4: [figure(() => import('@/components/figures/Pythagoras').then((m) => m.Pythagoras))],
  G6: [figure(() => import('@/components/figures/InscribedAngle').then((m) => m.InscribedAngle))],
}

export const figuresOf = (chapterCode: string): Figure[] => FIGURES[chapterCode] ?? []
