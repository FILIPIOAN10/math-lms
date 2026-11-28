-- „Test asemănător”: from a graded paper, a test for that one student made of questions similar to the ones they lost
-- points on (from the teacher's other tests or the collection), so the teacher sees whether the explanations stuck.
-- Remembered so the two papers can be compared question by question: the paper the test follows, and for each of its
-- questions the one it stands in for. Both are only links: deleting the paper or the old test leaves the new test whole.
ALTER TABLE quizzes ADD COLUMN follow_up_of_attempt_id BIGINT REFERENCES quiz_attempts (id) ON DELETE SET NULL;
ALTER TABLE quiz_items ADD COLUMN follow_up_of_item_id BIGINT REFERENCES quiz_items (id) ON DELETE SET NULL;

-- Few rows have them; the indexes serve the comparison lookups and the SET NULL on delete.
CREATE INDEX idx_quizzes_follow_up_of_attempt ON quizzes (follow_up_of_attempt_id)
    WHERE follow_up_of_attempt_id IS NOT NULL;
CREATE INDEX idx_quiz_items_follow_up_of_item ON quiz_items (follow_up_of_item_id)
    WHERE follow_up_of_item_id IS NOT NULL;
