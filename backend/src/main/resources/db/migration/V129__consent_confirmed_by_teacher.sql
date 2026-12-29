-- A "yes" the app cannot check opens nothing by itself: a student who says they are 16, or an answer from an address the
-- student typed as a parent's. TO_CONFIRM: it was given, and a teacher has yet to confirm who gave it.
ALTER TABLE users DROP CONSTRAINT ck_users_consent_state;
ALTER TABLE users ADD CONSTRAINT ck_users_consent_state
    CHECK (consent_state IN ('NOT_ASKED', 'WAITING', 'TO_CONFIRM', 'GIVEN', 'REFUSED', 'WITHDRAWN'));

-- Is parent_email known to be a parent's? Yes for a linked parent's account, an address the teacher wrote and one the
-- teacher confirmed. Agreements already given stay good, so their address counts as confirmed.
ALTER TABLE student_consents ADD COLUMN address_confirmed BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE student_consents c SET address_confirmed = TRUE
FROM users u
WHERE u.id = c.student_id AND c.answered_by = 'PARENT_EMAIL' AND u.consent_state IN ('GIVEN', 'WITHDRAWN');
