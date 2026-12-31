-- What the teacher wrote on a student's photo: lines drawn on top of it (see PhotoInk); the photo's file never changes.
ALTER TABLE response_photos ADD COLUMN teacher_ink JSONB;
