-- 5.3 Calendar: one revocable bearer-token subscription per account; only its SHA-256 digest is stored.
ALTER TABLE users ADD COLUMN calendar_token_hash VARCHAR(64);
CREATE UNIQUE INDEX uk_users_calendar_token_hash ON users (calendar_token_hash) WHERE calendar_token_hash IS NOT NULL;

-- Announcements can optionally represent a dated event in the calendar.
ALTER TABLE class_announcements ADD COLUMN event_at TIMESTAMPTZ;
CREATE INDEX idx_class_announcements_event_at ON class_announcements (school_class_id, event_at)
    WHERE event_at IS NOT NULL;
