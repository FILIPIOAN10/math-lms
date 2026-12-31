import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import { roCount } from '@/lib/format'
import { useTeacherDigest } from '@/lib/queries'

/** This many students are named; the rest are a number. */
const NAMES_MAX = 6

/**
 * „Săptămâna trecută”: Monday's summary on the teacher's home page, one row per class. Nothing at all before the first
 * one, or when it cannot be read: it is only a look back.
 */
export function TeacherWeekSection() {
  const digest = useTeacherDigest().data
  if (!digest || digest.classes.length === 0) return null
  return (
    <HomeSection title="Săptămâna trecută">
      <Card>
        <CardContent className="divide-y py-2 text-sm">
          {digest.classes.map((c) => (
            <div key={c.classId} data-testid="teacher-week" className="space-y-1 py-2">
              <p className="font-medium">
                <Link to={`/admin/classes/${c.classId}`} className="hover:underline">{c.className}</Link>
              </p>
              {c.toGrade === 0 && c.noHomework.length === 0 && (
                <p className="text-muted-foreground">Nimic în urmă.</p>
              )}
              {c.toGrade > 0 && (
                <p>{c.toGrade === 1 ? 'O lucrare aștepta' : `${roCount(c.toGrade, 'lucrare', 'lucrări')} așteptau`} corectare.</p>
              )}
              {c.noHomework.length > 0 && (
                <p>
                  <span className="text-muted-foreground">Fără nicio temă predată: </span>
                  {c.noHomework.slice(0, NAMES_MAX).map((s, i) => (
                    <span key={s.studentId}>
                      {i > 0 && ', '}
                      <Link to={`/admin/students/${s.studentId}`} className="hover:underline">{s.fullName}</Link>
                    </span>
                  ))}
                  {c.noHomework.length > NAMES_MAX && ` și încă ${c.noHomework.length - NAMES_MAX}`}
                </p>
              )}
              {c.weakest && (
                <p>
                  <span className="text-muted-foreground">Capitolul cel mai slab: </span>
                  {c.weakest.title} <span className="tabular-nums text-muted-foreground">({c.weakest.percent}%)</span>
                </p>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </HomeSection>
  )
}
