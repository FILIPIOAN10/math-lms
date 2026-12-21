import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'

const api = vi.hoisted(() => ({ deleteQuiz: vi.fn(), setQuizPublished: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { deleteQuizzesAsking } from '@/lib/deleteQuizzes'

const refused = (header: string, count: number) => new ApiError(409, '', new Headers({ [header]: String(count) }))
const A = { id: 1, title: 'Fracții' }
const B = { id: 2, title: 'Ecuații' }
const C = { id: 3, title: 'Arii' }

describe('deleteQuizzesAsking', () => {
  afterEach(() => vi.resetAllMocks())

  it('nothing chosen asks nothing', async () => {
    const confirm = vi.fn()
    expect(await deleteQuizzesAsking([], confirm)).toEqual({ asked: false, failures: [] })
    expect(confirm).not.toHaveBeenCalled()
  })

  it('a "no" deletes nothing', async () => {
    const confirm = vi.fn().mockResolvedValue(false)
    expect(await deleteQuizzesAsking([A, B], confirm)).toEqual({ asked: false, failures: [] })
    expect(confirm.mock.calls[0][0].title).toBe('Ștergi 2 teste?')
    expect(api.deleteQuiz).not.toHaveBeenCalled()
  })

  it('deletes them all after one yes', async () => {
    api.deleteQuiz.mockResolvedValue(undefined)
    const confirm = vi.fn().mockResolvedValue(true)
    expect(await deleteQuizzesAsking([A, B], confirm)).toEqual({ asked: true, failures: [] })
    expect(api.deleteQuiz.mock.calls).toEqual([[1], [2]])
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('a test students are writing is unpublished first, after its own question', async () => {
    api.deleteQuiz.mockRejectedValueOnce(refused('X-Attempts-In-Progress', 3)).mockResolvedValue(undefined)
    api.setQuizPublished.mockResolvedValue(undefined)
    const confirm = vi.fn().mockResolvedValue(true)

    const result = await deleteQuizzesAsking([A], confirm)

    expect(confirm.mock.calls[1][0].title).toBe('Elevii lucrează acum la 1 test. Îl depublic și îl șterg?')
    expect(api.setQuizPublished).toHaveBeenCalledWith(1, false)
    expect(api.deleteQuiz.mock.calls).toEqual([[1], [1]])
    expect(result.failures).toEqual([])
  })

  it('tests with handed-in papers go, grades and all, only after a third yes', async () => {
    api.deleteQuiz.mockImplementation((id: number, withGrades?: boolean) =>
      id === 2 && !withGrades ? Promise.reject(refused('X-Handed-In-Attempts', 4)) : Promise.resolve())
    const confirm = vi.fn().mockResolvedValue(true)

    await deleteQuizzesAsking([A, B], confirm)

    expect(confirm.mock.calls[1][0].title).toBe('Ștergi și testele predate, cu tot cu note?')
    expect(api.deleteQuiz).toHaveBeenLastCalledWith(2, true)
  })

  it('a "no" to the grades keeps those tests', async () => {
    api.deleteQuiz.mockRejectedValue(refused('X-Handed-In-Attempts', 4))
    const confirm = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const result = await deleteQuizzesAsking([B], confirm)
    expect(api.deleteQuiz).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ asked: true, failures: [] })
  })

  it('any other failure is one line per test, and the rest still go', async () => {
    api.deleteQuiz.mockImplementation((id: number) => (id === 3 ? Promise.reject(new ApiError(500, '')) : Promise.resolve()))
    const confirm = vi.fn().mockResolvedValue(true)
    const result = await deleteQuizzesAsking([A, C], confirm)
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toMatch(/^Arii: /)
    expect(api.deleteQuiz).toHaveBeenCalledWith(1)
  })

  it('an unpublish that fails is reported and that test is not deleted', async () => {
    api.deleteQuiz.mockRejectedValueOnce(refused('X-Attempts-In-Progress', 1))
    api.setQuizPublished.mockRejectedValue(new ApiError(500, ''))
    const confirm = vi.fn().mockResolvedValue(true)
    const result = await deleteQuizzesAsking([A], confirm)
    expect(result.failures[0]).toMatch(/^Fracții: /)
    expect(api.deleteQuiz).toHaveBeenCalledTimes(1)
  })
})
