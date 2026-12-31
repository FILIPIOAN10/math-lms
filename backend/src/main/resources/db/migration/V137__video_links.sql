-- An explanation on video for a question or a chapter of theory: only the YouTube id is kept (common/VideoLink), never an
-- address, so nothing else can be framed. NULL = none.
ALTER TABLE quiz_items ADD COLUMN video_id VARCHAR(20);
ALTER TABLE en_chapters ADD COLUMN video_id VARCHAR(20);
