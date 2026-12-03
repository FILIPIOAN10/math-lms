-- 4.2 Question bank: search the teacher's questions by their text, and let the teacher overrule the difficulty the
-- app works out from the answers (EASY / MEDIUM / HARD; null = worked out).
ALTER TABLE quiz_items ADD COLUMN difficulty_override VARCHAR(10)
    CHECK (difficulty_override IN ('EASY', 'MEDIUM', 'HARD'));
ALTER TABLE quiz_items ADD COLUMN search tsvector
    GENERATED ALWAYS AS (to_tsvector('simple', coalesce(statement, ''))) STORED;
CREATE INDEX idx_quiz_items_search ON quiz_items USING GIN (search);
