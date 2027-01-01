import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ItemCard } from '@/components/quiz/ItemCard'
import type { QuizItemDto } from '@/lib/api'

const choice = {
  id: 1, type: 'SINGLE_CHOICE', statement: 'Cât fac doi ori trei?', points: 5, chapterId: null, enChapterId: null, image: null,
  imageRequired: false, parts: [], solution: null,
  options: [{ id: 1, text: '6', correct: true }, { id: 2, text: '5', correct: false }],
} as unknown as QuizItemDto

const show = (item: QuizItemDto) => render(
  <ItemCard item={item} label="I.1" local={1} chapterTitle={null} enChapter={null} onEdit={vi.fn()} menu={[]} />,
)

describe('ItemCard', () => {
  it('shows the teacher the worked solution of a multiple choice question', () => {
    show({ ...choice, solution: 'Înmulțim cele două numere.' })
    expect(screen.getByText('Rezolvare')).toBeInTheDocument()
    expect(screen.getByText('Înmulțim cele două numere.')).toBeInTheDocument()
  })

  it('leaves the place out when the question has no solution', () => {
    show(choice)
    expect(screen.queryByText('Rezolvare')).not.toBeInTheDocument()
  })
})
