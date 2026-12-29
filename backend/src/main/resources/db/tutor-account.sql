-- What the tutor service's own database account may do (docs/DEPLOY.md, section 10): the lessons it reads and writes, and
-- nothing about people. Run at every start by TutorDatabaseAccount, so a line added or taken out here takes effect with the
-- release, and after a restore. tutor/tests/test_database_account.py runs the tutor's code with exactly these rights.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM mathlms_tutor;
GRANT USAGE ON SCHEMA public TO mathlms_tutor;

-- The chapters, their photos, solved examples and places in the exam paper: read.
GRANT SELECT ON en_chapters, en_chapter_photos, en_chapter_examples, en_chapter_slots TO mathlms_tutor;
-- On a chapter it writes only the text of the page, and takes the lesson back from students when that text is new.
GRANT UPDATE (notes, notes_generated_md5, lesson_published) ON en_chapters TO mathlms_tutor;

-- Its own work: transcripts, passages, written-out pages, drawings, lessons, the index of similar exercises.
GRANT SELECT, INSERT, UPDATE ON tutor_photo_transcripts, en_photo_lessons, en_chapter_lessons TO mathlms_tutor;
GRANT SELECT, INSERT, UPDATE, DELETE ON tutor_chunks, en_photo_drawings TO mathlms_tutor;
GRANT SELECT, INSERT, DELETE ON similar_index TO mathlms_tutor;

-- Of a question only its statement (not the answers); of the AI costs, only adding a line.
GRANT SELECT (id, statement) ON quiz_items TO mathlms_tutor;
GRANT INSERT (feature, model, input_tokens, output_tokens, created_at) ON ai_usage TO mathlms_tutor;
