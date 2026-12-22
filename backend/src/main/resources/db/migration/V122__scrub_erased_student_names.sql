-- GDPR: an erasure left the student's name behind in two places that a tombstoned account does not take with it.
-- GdprErasureService handles both from now on; this cleans what earlier erasures left.

-- The parents' progress reports are frozen copies naming the student, with the teacher's comment about them.
DELETE FROM progress_reports WHERE student_id IN (SELECT id FROM users WHERE erased);

-- A simulation's description names the student it was made for, and a copy of the test carries the same words. Nobody
-- can be renamed, so a description naming no current account names an erased one; where a namesake is still there,
-- the erased student's own simulations are found by the attempt.
UPDATE quizzes q SET description = 'Simulare EN generată din bancă.'
 WHERE q.description LIKE 'Simulare EN generată din bancă pentru %'
   AND (NOT EXISTS (SELECT 1 FROM users u
                     WHERE NOT u.erased
                       AND q.description = 'Simulare EN generată din bancă pentru ' || u.full_name || '.')
        OR (q.simulation AND EXISTS (SELECT 1 FROM quiz_attempts a JOIN users u ON u.id = a.student_id
                                      WHERE a.quiz_id = q.id AND u.erased)));
