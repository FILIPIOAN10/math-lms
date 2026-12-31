import { describe, expect, it } from 'vitest'
import {
  angleAt, angleOnCircle, anglePath, arcAvoiding, distance, linearText, pointOnCircle, roNumber, roundKeepingSum,
  triangleAngles, triangleArea, turnBetween,
} from '@/lib/geometry'

const P = (x: number, y: number) => ({ x, y })

describe('geometry', () => {
  it('lengths, angles and the area of a 3-4-5 triangle', () => {
    const [a, b, c] = [P(0, 0), P(4, 0), P(0, 3)]
    expect(distance(b, c)).toBe(5)
    expect(triangleArea(a, b, c)).toBe(6)
    const [A, B, C] = triangleAngles(a, b, c)
    expect(A).toBeCloseTo(90)
    expect(B).toBeCloseTo(36.87, 2)
    expect(C).toBeCloseTo(53.13, 2)
  })

  it('an angle is measured the short way round, also across the left side', () => {
    expect(angleAt(P(0, 0), P(-1, 0.1), P(-1, -0.1))).toBeCloseTo(11.42, 2)
  })

  it('rounded angles still add up to 180', () => {
    expect(roundKeepingSum([59.6, 60.2, 60.2])).toEqual([60, 60, 60])
    expect(roundKeepingSum([60.5, 59.7, 59.8])).toEqual([60, 60, 60])
    expect(roundKeepingSum([90, 45, 45])).toEqual([90, 45, 45])
  })

  it('a point on a circle and back to its angle, counterclockwise from the right', () => {
    const top = pointOnCircle(P(100, 100), 50, 90)
    expect(top.x).toBeCloseTo(100)
    expect(top.y).toBeCloseTo(50)
    for (const angle of [0, 45, 135, 200, 330]) {
      expect(angleOnCircle(P(100, 100), pointOnCircle(P(100, 100), 50, angle))).toBeCloseTo(angle)
    }
  })

  it('the arc between two points on the side the third is not on', () => {
    expect(turnBetween(350, 10)).toBe(20)
    expect(arcAvoiding(210, 330, 90)).toBe(120)
    expect(arcAvoiding(210, 330, 270)).toBe(240)
    expect(arcAvoiding(330, 210, 90)).toBe(120)
  })

  it('the mark of an angle bends away from its corner whichever side comes first', () => {
    expect(anglePath(P(0, 0), P(10, 0), P(0, 10), 5)).toBe('M 0 0 L 5 0 A 5 5 0 0 1 0 5 Z')
    expect(anglePath(P(0, 0), P(0, 10), P(10, 0), 5)).toBe('M 0 0 L 0 5 A 5 5 0 0 0 5 0 Z')
  })

  it('numbers and ax + b as they are written by hand', () => {
    expect(roNumber(-2.5)).toBe('−2,5')
    expect(roNumber(-0)).toBe('0')
    expect(roNumber(1 / 3)).toBe('0,33')
    expect([linearText(2, -1), linearText(1, 0), linearText(-1, 3), linearText(0, -4), linearText(0.5, 1)])
      .toEqual(['2x − 1', 'x', '−x + 3', '−4', '0,5x + 1'])
  })
})
