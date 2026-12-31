-- „Întrebarea asta e greșită": a student who handed the test in says what is wrong with a question. One row per (question,
-- student), so flagging twice counts once; the teacher closes a question's flags all at once. Only what still waits is
-- kept here: a closed flag is a deleted row.
CREATE TABLE item_flags (
    item_id    BIGINT       NOT NULL REFERENCES quiz_items (id) ON DELETE CASCADE,
    student_id BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    reason     VARCHAR(20)  NOT NULL CHECK (reason IN ('WRONG_KEY', 'UNCLEAR', 'TYPO', 'FIGURE')),
    note       VARCHAR(300),
    created_at TIMESTAMPTZ  NOT NULL,
    PRIMARY KEY (item_id, student_id)
);

CREATE INDEX idx_item_flags_student ON item_flags (student_id);
