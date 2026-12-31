-- The teacher's spoken comment on one answer: the name of its file in the uploads (like a photo of a solution). NULL =
-- none. The student hears it once the grade is final (quiz/VoiceNotes).
ALTER TABLE item_responses ADD COLUMN teacher_audio_key TEXT;
