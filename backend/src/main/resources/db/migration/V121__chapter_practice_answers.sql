-- Audit L5 (2026-12-09b): the study plan ticked a chapter's practice or mini test on the browser's word, since the
-- practice page counts its right answers itself. The answers checked there are now kept for a few hours, so the server
-- ticks a step only when they back it (ChapterPracticeLog); a nightly run deletes those older than a visit. Deleting
-- the account, the chapter or the question deletes its rows.
CREATE TABLE chapter_practice_answers (
    id          BIGSERIAL   PRIMARY KEY,
    student_id  BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    chapter_id  BIGINT      NOT NULL REFERENCES en_chapters (id) ON DELETE CASCADE,
    item_id     BIGINT      NOT NULL REFERENCES quiz_items (id) ON DELETE CASCADE,
    correct     BOOLEAN     NOT NULL,
    answered_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_chapter_practice_answers_student ON chapter_practice_answers (student_id, chapter_id, answered_at);
CREATE INDEX idx_chapter_practice_answers_chapter ON chapter_practice_answers (chapter_id);
CREATE INDEX idx_chapter_practice_answers_item ON chapter_practice_answers (item_id);
