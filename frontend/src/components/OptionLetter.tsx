import { optionLetter } from '@/lib/format'

/**
 * "b)" in front of an option, as on the paper test and in the barem, so "răspunsul b" means the same on screen and in
 * class. It lies over the row's radio, which is the square around it (optionRadioClass). The space after it keeps "b) 75" one phrase for a screen reader (a flex row ignores it on screen).
 */
export function OptionLetter({ index }: { index: number }) {
  return (
    <>
      <span className="pointer-events-none absolute top-1/2 left-2.5 w-9 -translate-y-1/2 text-center font-semibold group-has-checked/option:text-primary-foreground">{optionLetter(index)})</span>{' '}
    </>
  )
}
