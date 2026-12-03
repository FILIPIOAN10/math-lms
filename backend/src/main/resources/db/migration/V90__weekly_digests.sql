-- "Săptămâna ta" (Prioritatea 2 / C): Monday morning's summary of the week before, kept once per student and week so
-- the job can run again without ringing twice, and the page can show it all week. payload = the summary as JSON
-- (counts, grades, badges), built once from the data of that week. (users.weekly_digest_enabled came with V88.)
CREATE TABLE weekly_digests (
    student_id BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    week_start DATE        NOT NULL,
    payload    JSONB       NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (student_id, week_start)
);
