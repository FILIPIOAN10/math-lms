-- The journal no longer copies a teacher's name into the text of a class hand-over: who it is stays in
-- related_user_id (shown while the account exists), and an erased teacher's name must not survive in old rows.
UPDATE admin_audit_log SET details = 'clasa a fost dată altui profesor'
 WHERE details LIKE 'clasa a fost dată profesorului %';
