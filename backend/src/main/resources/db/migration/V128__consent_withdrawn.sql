-- A student may take back the agreement a parent gave (V127), which stops the account. That used to put them back to
-- NOT_ASKED, where they could say they were 16 and agree in the parent's place. WITHDRAWN remembers that a parent
-- answers for this student: only a parent's new answer, or the teacher, opens the account again.
ALTER TABLE users DROP CONSTRAINT ck_users_consent_state;
ALTER TABLE users ADD CONSTRAINT ck_users_consent_state
    CHECK (consent_state IN ('NOT_ASKED', 'WAITING', 'GIVEN', 'REFUSED', 'WITHDRAWN'));
