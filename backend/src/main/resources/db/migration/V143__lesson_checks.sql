-- „Ai înțeles?": a few questions under a chapter's lesson, answered on the spot. No points, and nothing is kept about who
-- answered what. options = the texts, in order; correct_index counts from 0.
CREATE TABLE lesson_checks (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    en_chapter_id BIGINT        NOT NULL REFERENCES en_chapters (id) ON DELETE CASCADE,
    position      INT           NOT NULL,
    question      VARCHAR(1000) NOT NULL,
    options       JSONB         NOT NULL,
    correct_index INT           NOT NULL CHECK (correct_index >= 0),
    explanation   VARCHAR(1000)
);

CREATE INDEX idx_lesson_checks_chapter ON lesson_checks (en_chapter_id, position);
