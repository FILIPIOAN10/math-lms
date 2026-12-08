-- app.ai.savings.share-readings: the same pages already read for any teacher are reused (an official EN paper, a
-- textbook page). V45's index starts with teacher_id, so this lookup needs its own.
CREATE INDEX idx_ai_imports_shared_reuse ON ai_imports (pages_hash, id DESC) WHERE status = 'DONE';
