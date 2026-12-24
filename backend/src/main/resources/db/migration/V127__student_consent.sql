-- The agreement a student needs before using the app: a parent's under 16 (GDPR art. 8; Romania set no other age), their
-- own from 16. users.consent_state is what the app checks at every request; whoever was not asked yet is asked at their
-- next sign-in. users.ai_consent is the separate, optional agreement that an AI provider may read the student's own
-- photos and questions. Both mean something only for a student's account.
ALTER TABLE users
    ADD COLUMN consent_state VARCHAR(20) NOT NULL DEFAULT 'NOT_ASKED',
    ADD COLUMN ai_consent    BOOLEAN     NOT NULL DEFAULT FALSE,
    ADD CONSTRAINT ck_users_consent_state CHECK (consent_state IN ('NOT_ASKED', 'WAITING', 'GIVEN', 'REFUSED'));

-- What is behind the state, one row per student once something was asked or answered: where the request went, who
-- answered, when, and which version of the privacy page they had in front of them. link_code opens the parent's page
-- from the email, without an account; another address gets another code, so a mistyped one no longer opens anything.
-- The earlier answers are in the journal (admin_audit_log).
CREATE TABLE student_consents (
    student_id           BIGINT       PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    parent_email         VARCHAR(255),
    link_code            VARCHAR(40)  UNIQUE,
    sent_at              TIMESTAMPTZ,
    answered_by          VARCHAR(20)  CHECK (answered_by IN ('STUDENT', 'PARENT_EMAIL', 'PARENT_ACCOUNT', 'PAPER')),
    answered_at          TIMESTAMPTZ,
    parent_name          VARCHAR(255),
    notice_version       VARCHAR(20),
    recorded_by          BIGINT       REFERENCES users (id) ON DELETE SET NULL,
    erasure_requested_at TIMESTAMPTZ,
    CONSTRAINT ck_student_consents_answer CHECK ((answered_by IS NULL) = (answered_at IS NULL))
);

CREATE INDEX idx_student_consents_recorded_by ON student_consents (recorded_by);
