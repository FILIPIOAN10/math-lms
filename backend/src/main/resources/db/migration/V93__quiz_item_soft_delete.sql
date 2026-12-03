-- 3.6 Undo: a deleted question stays for a while so "Anulează" can bring it back. The app reads only rows with
-- deleted_at null (@SQLRestriction on QuizItem, and every native query says so); the nightly purge removes for good
-- what was deleted more than a day ago. A restore is allowed for 10 minutes.
ALTER TABLE quiz_items ADD COLUMN deleted_at TIMESTAMPTZ;
ALTER TABLE quiz_items ADD COLUMN deleted_by BIGINT REFERENCES users (id) ON DELETE SET NULL;
CREATE INDEX idx_quiz_items_deleted_at ON quiz_items (deleted_at) WHERE deleted_at IS NOT NULL;
