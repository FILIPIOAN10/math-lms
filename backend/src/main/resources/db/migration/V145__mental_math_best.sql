-- „Calcul rapid": the most right answers a student gave in one minute, per level. Only the record, only for them.
CREATE TABLE mental_math_best (
    student_id BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    level      VARCHAR(20) NOT NULL,
    best       INT         NOT NULL CHECK (best BETWEEN 0 AND 60),
    played_on  DATE        NOT NULL,
    PRIMARY KEY (student_id, level)
);
