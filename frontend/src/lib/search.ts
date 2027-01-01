/** A list shows its search and filters from this many rows: a shorter one is read at a glance. */
export const FILTER_FROM = 5

/** Lower case and without diacritics, so "Stefan" finds "Ștefan" and "ana" finds "Ană". */
export function searchKey(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('ro')
}

const isNumber = (word: string) => /^\d+$/.test(word)

/** Whether `key` has the word; a number only as a whole one, so "2" is not found in "21" ("8" still is in "8A"). */
function hasWord(key: string, word: string): boolean {
  return isNumber(word) ? key.split(/\D+/).includes(word) : key.includes(word)
}

/** A description without its numbers: "Timp de lucru: 2 ore" must not answer a search for test 2. */
export function wordsOnly(text: string | null | undefined): string {
  return (text ?? '').replace(/\d+/g, ' ')
}

/**
 * Whether a row matches what was typed: every word of the query must be in one of the row's fields, in any order
 * ("ana 7a" finds the student Ana in class 7A). A number belongs to the word typed before it: "testul 8" is not
 * "Testul 5" of class 8A, while "ana 8" still finds Ana of 8A, whose name has no number. Punctuation typed alone ("-")
 * is skipped. An empty query matches everything.
 */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const words = searchKey(query).split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word))
  const keys = fields.filter((f): f is string => Boolean(f)).map(searchKey)
  return words.every((word, i) => {
    const found = keys.filter((key) => hasWord(key, word))
    const before = words[i - 1]
    if (found.length === 0 || !isNumber(word) || before === undefined || isNumber(before)) return found.length > 0
    const named = keys.filter((key) => hasWord(key, before))
    return named.some((key) => found.includes(key) || !/\d/.test(key))
  })
}
