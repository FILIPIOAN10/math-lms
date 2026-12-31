-- "Amintește-mi să exersez la": the time a student chose (Europe/Bucharest; NULL = no reminder), and the day the last one
-- was sent. The day is claimed in one UPDATE (see StudyReminderService), so two servers never send it twice.
ALTER TABLE users ADD COLUMN study_reminder_at TIME;
ALTER TABLE users ADD COLUMN study_reminder_sent_on DATE;
