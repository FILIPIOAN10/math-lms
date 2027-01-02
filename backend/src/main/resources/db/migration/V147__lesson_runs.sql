-- The lesson flow (ro.mathlms.lessonflow): write a chapter's lesson, check it, correct it, save it as a draft, wait for
-- the teacher. One run per chapter, the last one; starting again replaces it. The checkpoint (the graph's state after
-- its last finished step) lets a run stopped by an error or a restart go on without paying again for the steps done.
CREATE TABLE lesson_runs (
    chapter_id    BIGINT      PRIMARY KEY REFERENCES en_chapters (id) ON DELETE CASCADE,
    -- WAITING = the draft is saved and the teacher has not decided yet.
    status        VARCHAR(10) NOT NULL CHECK (status IN ('QUEUED', 'RUNNING', 'WAITING', 'DONE', 'FAILED')),
    error         TEXT,
    -- What the teacher asked to be changed, until the flow takes it.
    remarks       TEXT,
    checkpoint_id VARCHAR(64),
    node_id       VARCHAR(40),
    next_node_id  VARCHAR(40),
    state         TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
