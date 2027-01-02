import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AttemptResultView } from '@/components/AttemptResultView'
import type { AttemptResultViewDto } from '@/lib/api'

const graded: AttemptResultViewDto = {
  attemptId: 50,
  quizTitle: 'Simulare EN',
  status: 'GRADED',
  mode: 'TEST',
  finalScore: 13,
  maxScore: 15,
  items: [
    {
      itemId: 100, position: 1, type: 'SINGLE_CHOICE', statement: 'Alege B', points: 5, awardedPoints: 5, correct: true,
      selectedOptionText: 'Varianta B', correctOptionText: 'Varianta B', barem: null, photoUploaded: false, photoIds: [],
      hintsUsed: 0, hintsAvailable: 0, teacherComment: null,
    },
    {
      itemId: 101, position: 2, type: 'OPEN', statement: 'Rezolvă', points: 10, awardedPoints: 8, correct: null,
      selectedOptionText: null, correctOptionText: null, barem: 'x1 = 2', photoUploaded: true, photoIds: [41, 42],
      hintsUsed: 0, hintsAvailable: 0, teacherComment: 'Ai uitat unitatea de măsură.',
    },
  ],
  teacherComment: 'Lucrare îngrijită, bravo!',
  quizId: 10,
  practiceAllowed: false,
}

describe('AttemptResultView', () => {
  it('shows the student every page of their own photographed solution, in order (S2)', () => {
    render(<AttemptResultView result={graded} />, { wrapper: MemoryRouter })

    expect(screen.getByRole('img', { name: 'Poza ta pentru întrebarea 2, pagina 1' }))
      .toHaveAttribute('src', '/api/quiz/attempts/50/responses/101/photos/41')
    expect(screen.getByRole('img', { name: 'Poza ta pentru întrebarea 2, pagina 2' }))
      .toHaveAttribute('src', '/api/quiz/attempts/50/responses/101/photos/42')
  })

  it('does not try to show the photo to a parent (no endpoint of theirs serves it)', () => {
    render(<AttemptResultView result={graded} audience="parent" />, { wrapper: MemoryRouter })

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByText('Elevul a trimis 2 pagini cu rezolvarea.')).toBeInTheDocument()
  })

  it('tells a question left empty from one answered wrong: no red, its own word and count', () => {
    const wrong = { ...graded.items[0], correct: false, awardedPoints: 0, selectedOptionText: 'Varianta A' }
    const empty = { ...graded.items[0], itemId: 102, position: 3, correct: null, awardedPoints: null, selectedOptionText: null }
    render(<AttemptResultView result={{ ...graded, items: [wrong, graded.items[1], empty] }} />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('result-counts')).toHaveTextContent('1 parțială · 1 greșită · 1 fără răspuns')
    expect(screen.getByRole('button', { name: 'Întrebarea 3: Fără răspuns' })).toBeInTheDocument()
    expect(screen.getAllByTestId('item-verdict').map((v) => v.textContent)).toEqual(['Greșit', 'Parțial', 'Fără răspuns'])
    expect(screen.getByText('fără răspuns', { selector: 'em' }).closest('p')).not.toHaveClass('text-destructive')
    // still something to practise, and the right answer is still shown
    expect(screen.getByTestId('practice-mistakes')).toHaveTextContent('3 întrebări nu au ieșit complet')
  })

  it('lets the student say a question is wrong, never the parent, and remembers one already sent', () => {
    const sent = { ...graded, items: graded.items.map((i, n) => (n === 0 ? { ...i, flagged: true } : i)) }
    const { unmount } = render(<AttemptResultView result={sent} />, { wrapper: MemoryRouter })
    expect(screen.getAllByRole('button', { name: /^Semnalează o problemă/ })).toHaveLength(1)
    expect(screen.getAllByTestId('item-flagged')).toHaveLength(1)
    unmount()

    render(<AttemptResultView result={sent} audience="parent" />, { wrapper: MemoryRouter })
    expect(screen.queryByRole('button', { name: /^Semnalează o problemă/ })).not.toBeInTheDocument()
    expect(screen.queryByTestId('item-flagged')).not.toBeInTheDocument()
  })

  it('says what the corrections earned beside the grade, and what still waits for a try', () => {
    const wrong = { ...graded.items[0], correct: false, awardedPoints: 0, correctOptionText: null, selectedOptionText: 'Varianta A' }
    const result: AttemptResultViewDto = {
      ...graded, finalScore: 8, correctedScore: 10, correctionsLeft: 1,
      items: [{ ...wrong, correctionOpen: true }, graded.items[1], { ...wrong, itemId: 102, position: 3, correctedPoints: 2 }],
    }
    const { unmount } = render(<AttemptResultView result={result} />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('result-score-grade')).toHaveTextContent('5,80')
    expect(screen.getByTestId('result-corrected')).toHaveTextContent('Cu corecturi: 10 / 15 p · nota 7')
    expect(screen.getByTestId('correction-open')).toHaveTextContent('după ce încerci')
    expect(screen.getByTestId('item-corrected')).toHaveTextContent('Ai corectat: +2 p')
    expect(screen.getByTestId('corrections')).toHaveTextContent('Mai ai 1 întrebare')
    // no way to see the answer elsewhere first
    expect(screen.queryByTestId('practice-mistakes-link')).not.toBeInTheDocument()
    unmount()

    render(<AttemptResultView result={result} audience="parent" />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('corrections')).not.toBeInTheDocument()
    expect(screen.getByTestId('result-corrected')).toBeInTheDocument()
  })

  it('shows the grade as the big number once the attempt is graded, the points under it', () => {
    render(<AttemptResultView result={graded} />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('result-score')).toHaveTextContent(/Nota\s*8,80\s*13 \/ 15 puncte · 87%/)
    expect(screen.getByTestId('result-score-grade').className).toMatch(/text-6xl/)
  })

  it('throws confetti on the first 10 of a student, once, and not for a parent or a lower grade', () => {
    localStorage.clear()
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
    const ten = { ...graded, finalScore: 15 }

    const parent = render(<AttemptResultView result={ten} audience="parent" />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('confetti')).not.toBeInTheDocument()
    parent.unmount()

    const lower = render(<AttemptResultView result={graded} />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('confetti')).not.toBeInTheDocument()
    lower.unmount()

    const first = render(<AttemptResultView result={ten} />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('confetti')).toBeInTheDocument()
    first.unmount()

    render(<AttemptResultView result={ten} />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('confetti')).not.toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it("shows the teacher's comment on the paper and on each answer", () => {
    render(<AttemptResultView result={graded} />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('teacher-comment')).toHaveTextContent('Lucrare îngrijită, bravo!')
    const itemComments = screen.getAllByTestId('item-teacher-comment')
    expect(itemComments).toHaveLength(1)
    expect(itemComments[0]).toHaveTextContent('Ai uitat unitatea de măsură.')
  })

  it("shows the teacher's comments to a parent too", () => {
    render(<AttemptResultView result={graded} audience="parent" />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('teacher-comment')).toHaveTextContent('Lucrare îngrijită, bravo!')
    expect(screen.getByTestId('item-teacher-comment')).toHaveTextContent('Ai uitat unitatea de măsură.')
  })

  it("the student can listen to the teacher's recording; a parent has no player", () => {
    const spoken = { ...graded, items: graded.items.map((i, n) => (n === 0 ? { ...i, teacherAudio: true } : i)) }
    const { unmount } = render(<AttemptResultView result={spoken} />, { wrapper: MemoryRouter })
    expect(screen.getAllByTestId('item-voice-note')).toHaveLength(1)
    expect(screen.getByLabelText(/Comentariul vocal la întrebarea/)).toHaveAttribute('src', expect.stringMatching(/\/audio$/))
    unmount()

    render(<AttemptResultView result={spoken} audience="parent" />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('item-voice-note')).not.toBeInTheDocument()
  })

  it("renders the maths in the teacher's comments, like everywhere else, and keeps the line breaks", () => {
    const withMath = {
      ...graded,
      teacherComment: 'Ai scos factorul comun.\nRevezi $x^2-4=(x-2)(x+2)$.',
      items: graded.items.map((i) => (i.teacherComment ? { ...i, teacherComment: 'Aici era $\\frac{1}{2}$.' } : i)),
    }
    render(<AttemptResultView result={withMath} />, { wrapper: MemoryRouter })

    const paper = screen.getByTestId('teacher-comment')
    expect(paper.querySelector('.katex')).not.toBeNull()
    expect(paper).not.toHaveTextContent('$')
    expect(paper).toHaveTextContent('Ai scos factorul comun.')
    expect(paper.querySelector('[style*="pre-wrap"]')).not.toBeNull()
    expect(screen.getByTestId('item-teacher-comment').querySelector('.katex')).not.toBeNull()
  })

  it('shows no comment block when the teacher wrote none', () => {
    render(<AttemptResultView result={{ ...graded, teacherComment: null, items: [graded.items[0]] }} />, { wrapper: MemoryRouter })

    expect(screen.queryByTestId('teacher-comment')).not.toBeInTheDocument()
    expect(screen.queryByTestId('item-teacher-comment')).not.toBeInTheDocument()
  })

  it('maps the paper under the grade: a tile per question with its verdict, the counts in words', async () => {
    render(<AttemptResultView result={graded} />, { wrapper: MemoryRouter })
    const map = screen.getByTestId('result-map')
    expect(within(map).getByRole('button', { name: 'Întrebarea 1: Corect' })).toHaveAttribute('data-verdict', 'right')
    expect(within(map).getByRole('button', { name: 'Întrebarea 2: Parțial' })).toHaveAttribute('data-verdict', 'partial')
    expect(screen.getByTestId('result-counts')).toHaveTextContent('1 corectă · 1 parțială')
    expect(screen.getAllByTestId('item-verdict').map((v) => v.textContent)).toEqual(['Parțial'])
    // a tile of a question folded away shows it
    await userEvent.click(within(map).getByRole('button', { name: 'Întrebarea 1: Corect' }))
    expect(screen.getAllByTestId('item-verdict').map((v) => v.textContent)).toEqual(['Corect', 'Parțial'])
    expect(document.activeElement).toHaveTextContent('Întrebarea 1')
  })

  it('says it is waiting for the teacher while the open item is not graded', () => {
    const waiting: AttemptResultViewDto = {
      ...graded,
      status: 'SUBMITTED',
      finalScore: null,
      items: [graded.items[0], { ...graded.items[1], awardedPoints: null }],
    }

    render(<AttemptResultView result={waiting} />, { wrapper: MemoryRouter })

    expect(screen.queryByTestId('result-score')).not.toBeInTheDocument()
    expect(screen.getByText(/Grilele sunt corectate \(5 puncte până acum\)/)).toBeInTheDocument()
    expect(screen.getAllByTestId('item-verdict').map((v) => v.textContent)).toContain('În corectare')
  })

  it('words the student view in the second person and the parent view about the student', async () => {
    const { rerender } = render(<AttemptResultView result={graded} audience="student" />, { wrapper: MemoryRouter })
    await userEvent.click(screen.getByTestId('result-filter'))
    expect(screen.getByText(/Răspunsul tău:/)).toBeInTheDocument()
    expect(screen.getByText('Ai trimis 2 pagini cu rezolvarea.')).toBeInTheDocument()

    rerender(<AttemptResultView result={graded} audience="parent" />)
    expect(screen.getByText(/Răspunsul elevului:/)).toBeInTheDocument()
    expect(screen.getByText('Elevul a trimis 2 pagini cu rezolvarea.')).toBeInTheDocument()
    expect(screen.queryByText(/Răspunsul tău:/)).not.toBeInTheDocument()
  })

  it('shows the worked solution under the question, nothing to press', () => {
    render(<AttemptResultView result={graded} />, { wrapper: MemoryRouter })

    expect(screen.getByText('x1 = 2')).toBeInTheDocument()
    expect(screen.getAllByTestId('item-solution')[0]).toHaveTextContent('Rezolvare')
  })

  it('a grilă answered right has neither the solution nor the question to the teacher; a wrong one has both', () => {
    const right = { ...graded.items[0], barem: 'Scădem.' }
    const only = (item: typeof right) => render(<AttemptResultView result={{ ...graded, items: [item] }} />, { wrapper: MemoryRouter })
    const ask = () => screen.queryByRole('button', { name: 'Întreabă profesorul despre această întrebare' })
    const { unmount } = only(right)
    expect(screen.queryByTestId('item-solution')).not.toBeInTheDocument()
    expect(ask()).not.toBeInTheDocument()
    unmount()

    only({ ...right, correct: false, awardedPoints: 0, selectedOptionText: 'Varianta A' })
    expect(screen.getByTestId('item-solution')).toHaveTextContent('Scădem.')
    expect(ask()).toBeInTheDocument()
  })

  it('„De ce am greșit?” and „Dă-mi una asemănătoare” are not offered for now, even if asked before', () => {
    const wrong = { ...graded.items[0], correct: false, awardedPoints: 0, selectedOptionText: 'Varianta A', explanationRequested: true }
    render(<AttemptResultView result={{ ...graded, items: [wrong] }} />, { wrapper: MemoryRouter })

    expect(screen.queryByText(/De ce am greșit|Dă-mi una asemănătoare/)).not.toBeInTheDocument()
    expect(screen.queryByTestId('why-wrong-requested')).not.toBeInTheDocument()
  })

  it('shows the steps of each requirement under it', () => {
    render(<AttemptResultView result={{
      ...graded,
      items: [{
        ...graded.items[1], barem: null,
        parts: [{ id: 1, label: 'a', statement: 'Află suma.', points: 2, awardedPoints: 1, barem: 'Suma este 36.' }],
      }],
    }} />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('item-parts')).toHaveTextContent('Rezolvare a)Suma este 36.')
  })

  it('shows the correct answer next to a wrong one', () => {
    const wrong: AttemptResultViewDto = {
      ...graded,
      items: [{
        ...graded.items[0], correct: false, awardedPoints: 0, selectedOptionText: 'Varianta A',
        selectedOptionLetter: 'a', correctOptionLetter: 'b',
      }],
    }

    render(<AttemptResultView result={wrong} />, { wrapper: MemoryRouter })

    expect(screen.getByText(/Răspunsul tău:/)).toHaveTextContent('(greșit)')
    // the letters as on the paper test, so "b)" means the same thing in the barem and in class
    expect(screen.getByText(/Răspunsul tău:/)).toHaveTextContent('a) Varianta A')
    expect(screen.getByText(/Răspuns corect:/)).toHaveTextContent('b) Varianta B')
  })

  it('says a practice is not marked and shows how many choice questions were right, instead of a score', () => {
    const practice: AttemptResultViewDto = { ...graded, mode: 'PRACTICE', finalScore: null }

    render(<AttemptResultView result={practice} />, { wrapper: MemoryRouter })

    expect(screen.queryByTestId('result-score')).not.toBeInTheDocument()
    expect(screen.getByTestId('result-practice')).toHaveTextContent('fără notă')
    expect(screen.getByTestId('result-practice')).toHaveTextContent('Grile corecte: 1 din 1')
    expect(screen.getByTestId('mode-badge')).toHaveTextContent('Exersare')
  })

  it('shows no practice badge on a graded test', () => {
    render(<AttemptResultView result={graded} />, { wrapper: MemoryRouter })

    expect(screen.queryByTestId('mode-badge')).not.toBeInTheDocument()
  })

  it('shows how many hints were used per item and in total on a practice result', () => {
    const practice: AttemptResultViewDto = {
      ...graded,
      mode: 'PRACTICE',
      finalScore: null,
      items: [
        { ...graded.items[0], hintsUsed: 1, hintsAvailable: 2 },
        { ...graded.items[1], hintsUsed: 2, hintsAvailable: 3 },
      ],
    }

    render(<AttemptResultView result={practice} />, { wrapper: MemoryRouter })

    expect(screen.getAllByTestId('hints-used').map((n) => n.textContent)).toEqual([
      'Indicii folosite: 1 din 2',
      'Indicii folosite: 2 din 3',
    ])
    expect(screen.getByTestId('result-practice')).toHaveTextContent('Indicii folosite: 3 din 5')
  })

  it('says nothing about hints when the items had none', () => {
    render(<AttemptResultView result={{ ...graded, mode: 'PRACTICE', finalScore: null }} />, { wrapper: MemoryRouter })

    expect(screen.queryByTestId('hints-used')).not.toBeInTheDocument()
    expect(screen.getByTestId('result-practice')).not.toHaveTextContent('Indicii')
  })

  // --- S4: "Exersează greșelile" ---

  const withMistakes: AttemptResultViewDto = {
    ...graded,
    practiceAllowed: true,
    items: [{ ...graded.items[0], correct: false, awardedPoints: 0, selectedOptionText: 'Varianta A' }, graded.items[1]],
  }

  it('names what to go back to, sends the wrong grilă to the review and offers a practice of just those', () => {
    render(<AttemptResultView result={withMistakes} />, { wrapper: MemoryRouter })

    const card = screen.getByTestId('practice-mistakes')
    expect(card).toHaveTextContent('2 întrebări nu au ieșit complet')
    expect(card).toHaveTextContent('1 grilă greșită revine în recapitularea zilnică, începând de mâine.')
    expect(screen.getByRole('link', { name: 'recapitularea zilnică' })).toHaveAttribute('href', '/review')
    expect(screen.getByTestId('practice-mistakes-link')).toHaveAttribute('href', '/quizzes/10/take?mode=practice&only=100,101')
  })

  it('jumps to a question from its tile in the map', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    render(<AttemptResultView result={withMistakes} />, { wrapper: MemoryRouter })

    await userEvent.click(within(screen.getByTestId('result-map')).getByRole('button', { name: /^Întrebarea 2:/ }))

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    expect(document.activeElement).toHaveTextContent('Întrebarea 2')
  })

  it('starts with the questions not fully right, and shows the right ones on request', async () => {
    const third = { ...graded.items[0], itemId: 102, position: 3, statement: 'Alege C' }
    render(<AttemptResultView result={{ ...withMistakes, items: [...withMistakes.items, third] }} />, { wrapper: MemoryRouter })
    expect(screen.getByText('Alege B')).toBeInTheDocument()
    expect(screen.getByText('Rezolvă')).toBeInTheDocument()
    expect(screen.queryByText('Alege C')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Arată și răspunsurile corecte (1)' }))
    expect(screen.getByText('Alege C')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Doar greșelile (2)' }))
    expect(screen.queryByText('Alege C')).not.toBeInTheDocument()
  })

  it('never folds away a right answer the teacher commented on, and shows a parent everything', () => {
    const praised = { ...graded, items: [{ ...graded.items[0], teacherComment: 'Foarte frumos!' }, graded.items[1]] }
    const { unmount } = render(<AttemptResultView result={praised} />, { wrapper: MemoryRouter })
    expect(screen.getByText('Foarte frumos!')).toBeInTheDocument()
    unmount()
    render(<AttemptResultView result={graded} audience="parent" />, { wrapper: MemoryRouter })
    expect(screen.getByText('Alege B')).toBeInTheDocument()
  })

  it('keeps the SUBIECTUL heading over the first mistake shown under it', () => {
    const items = [
      { ...graded.items[0], section: 'SUBIECTUL I' },
      { ...graded.items[0], itemId: 102, position: 2, statement: 'A doua grilă', correct: false, awardedPoints: 0, section: 'SUBIECTUL I' },
      { ...graded.items[1], position: 3, section: 'SUBIECTUL al II-lea' },
    ]
    render(<AttemptResultView result={{ ...graded, items }} />, { wrapper: MemoryRouter })

    expect(screen.queryByText('Alege B')).not.toBeInTheDocument()
    expect(screen.getByText('SUBIECTUL I')).toBeInTheDocument()
    expect(screen.getByText('SUBIECTUL al II-lea')).toBeInTheDocument()
    expect(screen.getByText('2.')).toBeInTheDocument() // keeps its number from the paper
  })

  it('offers no "Doar greșelile" when every question is a mistake (it would hide nothing)', () => {
    render(<AttemptResultView result={withMistakes} />, { wrapper: MemoryRouter })
    expect(screen.queryByRole('button', { name: /Doar greșelile/ })).not.toBeInTheDocument()
  })

  describe('while the result is awaited (the answer key stays hidden)', () => {
    const keyHidden: AttemptResultViewDto = {
      ...withMistakes,
      practiceAllowed: false,
      answerKeyHidden: true,
      items: [
        { ...withMistakes.items[0], correctOptionText: null, correctOptionLetter: null, barem: null, mistake: null },
        { ...withMistakes.items[1], barem: null },
      ],
    }

    it('tells the student the right answers come with the grade, and shows no key', () => {
      render(<AttemptResultView result={keyHidden} />, { wrapper: MemoryRouter })

      expect(screen.getByTestId('answer-key-hidden')).toHaveTextContent(
        'Răspunsurile corecte și rezolvarea apar după ce termini testul și primești nota.')
      expect(screen.getByText(/Răspunsul tău:/)).toHaveTextContent('(greșit)')
      expect(screen.queryByText(/Răspuns corect:/)).not.toBeInTheDocument()
      expect(screen.queryByTestId('item-solution')).not.toBeInTheDocument()
    })

    it('offers no practice that would show the answers, and says when the grile come to the review', () => {
      render(<AttemptResultView result={keyHidden} />, { wrapper: MemoryRouter })

      const card = screen.getByTestId('practice-mistakes')
      expect(card).toHaveTextContent('2 întrebări nu au ieșit complet')
      expect(screen.queryByTestId('practice-mistakes-link')).not.toBeInTheDocument()
      expect(card).toHaveTextContent('1 grilă greșită revine în recapitularea zilnică după ce termini testul și primești nota.')
    })

    it('words the note about the student for a parent', () => {
      render(<AttemptResultView result={keyHidden} audience="parent" />, { wrapper: MemoryRouter })

      expect(screen.getByTestId('answer-key-hidden')).toHaveTextContent(
        'Răspunsurile corecte și rezolvarea apar după ce elevul termină testul și primește nota.')
    })

    it('says nothing when the key is shown', () => {
      render(<AttemptResultView result={withMistakes} />, { wrapper: MemoryRouter })

      expect(screen.queryByTestId('answer-key-hidden')).not.toBeInTheDocument()
    })
  })

  it('sends the student to the mistake notebook when the teacher did not open the quiz for practice', () => {
    render(<AttemptResultView result={{ ...withMistakes, practiceAllowed: false }} />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('practice-mistakes-link')).toHaveAttribute('href', '/caiet-greseli')
  })

  describe("practising the chapters of the mistakes (always the student's to start)", () => {
    const chapter = (id: number, title: string) => ({ id, code: `A${id}`, title, ready: true, revisionTopic: null })
    const missedTwo: AttemptResultViewDto = {
      ...withMistakes,
      practiceAllowed: false,
      items: [
        { ...withMistakes.items[0], enChapter: chapter(3, 'Procente') },
        { ...withMistakes.items[1], enChapter: chapter(6, 'Radicali') },
      ],
    }

    const links = () => within(screen.getByTestId('missed-chapters')).getAllByRole('link')
      .map((a) => [a.textContent, a.getAttribute('href')])

    it('links each missed chapter to its practice, the one that cost the most points first', () => {
      render(<AttemptResultView result={missedTwo} />, { wrapper: MemoryRouter })

      expect(links()).toEqual([['Procente', '/capitole/3/exersare'], ['Radicali', '/capitole/6/exersare']]) // 5 p, 2 p
    })

    it('names three chapters and keeps the others behind "Vezi toate capitolele"', async () => {
      const items = [1, 2, 3, 4, 5].map((n) => ({
        ...withMistakes.items[0], itemId: 200 + n, position: n, enChapter: chapter(n, `Capitol ${n}`),
      }))
      render(<AttemptResultView result={{ ...missedTwo, items }} />, { wrapper: MemoryRouter })
      expect(links().map(([title]) => title)).toEqual(['Capitol 1', 'Capitol 2', 'Capitol 3'])

      await userEvent.click(screen.getByRole('button', { name: 'Vezi toate capitolele (5)' }))
      expect(links()).toHaveLength(5)
      await userEvent.click(screen.getByRole('button', { name: 'Arată mai puține' }))
      expect(links()).toHaveLength(3)
    })

    it('leads to the lessons while a new attempt is open: practice would show the answers before it', () => {
      render(<AttemptResultView result={{ ...missedTwo, answerKeyHidden: true }} />, { wrapper: MemoryRouter })

      expect(links()[0][1]).toMatch(/^\/capitole\/3\?test=/)
    })
  })

  it('has nothing to say on a perfect paper, to a parent, or while the teacher is still grading', () => {
    const perfect = { ...graded, items: [graded.items[0], { ...graded.items[1], awardedPoints: 10 }] }
    const { rerender } = render(<AttemptResultView result={perfect} />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('practice-mistakes')).not.toBeInTheDocument()

    rerender(<AttemptResultView result={withMistakes} audience="parent" />)
    expect(screen.queryByTestId('practice-mistakes')).not.toBeInTheDocument()

    rerender(<AttemptResultView result={{ ...withMistakes, status: 'SUBMITTED', finalScore: null }} />)
    expect(screen.queryByTestId('practice-mistakes')).not.toBeInTheDocument()
  })

  it('sends the student to the chapter page of a question they lost points on (EN chapters)', () => {
    const chapter = { id: 1, code: 'A1', title: 'Ordinea efectuării operațiilor', ready: true, revisionTopic: null }
    const withChapters: AttemptResultViewDto = {
      ...graded,
      items: [
        { ...graded.items[0], enChapter: chapter }, // right: no link
        { ...graded.items[1], enChapter: { ...chapter, id: 17, code: 'G6', title: 'Cercul', revisionTopic: 'cerc' } }, // 8 / 10 p
      ],
    }
    render(<AttemptResultView result={withChapters} />, { wrapper: MemoryRouter })

    expect(screen.getAllByTestId('revision-links')).toHaveLength(1)
    expect(screen.getByTestId('revision-note')).toHaveTextContent('Dacă vrei să recapitulezi noțiunile despre cerc:')
    const lesson = screen.getByRole('link', { name: /Vezi lecția: G6 Cercul/ })
    // the lesson keeps the way back to this result, for its "Înapoi la test"
    expect(lesson.getAttribute('href')).toMatch(/^\/capitole\/17\?test=/)
    expect(lesson).not.toHaveAttribute('target')
    expect(screen.queryByRole('link', { name: /A1/ })).not.toBeInTheDocument()

    // ...and names those chapters at the top, next to "Exersează greșelile"
    const missed = screen.getByTestId('missed-chapters')
    expect(missed).toHaveTextContent('De exersat mai întâi:Cercul')
    expect(within(missed).getByRole('link', { name: 'Cercul' })).toHaveAttribute('href', '/capitole/17/exersare')
  })

  it('tells the student what the final result they typed for each requirement was worth (V72)', () => {
    const withResults: AttemptResultViewDto = {
      ...graded,
      items: [{
        ...graded.items[1],
        barem: null,
        parts: [
          { id: 31, label: 'a', statement: 'Arată că x = 25.', points: 2, barem: 'x = 25', awardedPoints: 2 },
          {
            id: 32, label: 'b', statement: 'Calculează aria.', points: 3, barem: 'A = 24', awardedPoints: 3,
            typedResult: '24,0', expectedResult: '24', resultCheck: 'RIGHT',
          },
          {
            id: 33, label: 'c', statement: 'Determină y.', points: 5, barem: 'y = 1/2', awardedPoints: 3,
            typedResult: '3', expectedResult: '1/2', resultCheck: 'WRONG',
          },
        ],
      }],
    }
    render(<AttemptResultView result={withResults} />, { wrapper: MemoryRouter })

    const lines = screen.getAllByTestId('result-check')
    expect(lines).toHaveLength(2) // a) asked for no result
    expect(lines[0]).toHaveTextContent('Rezultatul tău: 24,0 ✓ corect')
    expect(lines[1]).toHaveTextContent('Rezultatul tău: 3 ✗ greșit · în barem: 1/2')
  })

  it('while the test can be handed in again, shows what was typed without saying whether it is right', () => {
    const hidden: AttemptResultViewDto = {
      ...graded,
      items: [{
        ...graded.items[1],
        barem: null,
        parts: [
          // As the server sends it with the key hidden: no barem, no expected result, no verdict.
          { id: 32, label: 'b', statement: 'Calculează aria.', points: 10, barem: null, awardedPoints: 8, typedResult: '25', expectedResult: null, resultCheck: null },
        ],
      }],
    }
    render(<AttemptResultView result={hidden} />, { wrapper: MemoryRouter })

    const line = screen.getByTestId('result-check')
    expect(line).toHaveTextContent('Rezultatul tău: 25')
    expect(line).not.toHaveTextContent(/corect|greșit|barem/)
  })
})
