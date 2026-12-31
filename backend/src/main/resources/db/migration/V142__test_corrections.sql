-- „Corectează-ți greșelile, pentru puncte": on a test with the switch on, a student gets one more try at each grilă or
-- number they got wrong, once the paper has its final grade. What it earns is kept next to the answer, never in the grade.
ALTER TABLE quizzes ADD COLUMN corrections BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE item_responses
    ADD COLUMN corrected_points INT CHECK (corrected_points >= 0),
    ADD COLUMN corrected_at TIMESTAMPTZ;
