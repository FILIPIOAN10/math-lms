-- First-run state kept on the server, so it follows the account to every device (Prioritatea 2 / A).
-- tour_completed_at: the guided tour was finished or skipped (NULL = show it once at the next visit).
-- checklist_hidden_at: "Primii pași" on Acasă was put away with "Ascunde".
-- weekly_digest_enabled: the Monday "Săptămâna ta" email (C); the in-app summary is always there.
ALTER TABLE users
    ADD COLUMN tour_completed_at TIMESTAMPTZ,
    ADD COLUMN checklist_hidden_at TIMESTAMPTZ,
    ADD COLUMN weekly_digest_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- The accounts already using the app know their way around: the tour is for the new ones (it stays one click away
-- in Contul meu, "Arată din nou turul").
UPDATE users SET tour_completed_at = now();
