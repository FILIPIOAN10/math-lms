-- The teacher's Monday summary: per class, the papers that waited, who handed in no homework, the weakest chapter. Kept
-- once per teacher and week, like weekly_digests, so a second run rings nothing. The students are kept by id only and
-- named when it is read, so an erased account leaves no name here.
CREATE TABLE teacher_digests (
    teacher_id BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    week_start DATE        NOT NULL,
    data       JSONB       NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (teacher_id, week_start)
);
