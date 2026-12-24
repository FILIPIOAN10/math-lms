"""A throw-away database built from the real Flyway migrations (needs the dev Postgres up; skipped otherwise - except in
CI, where a missing database is a failure, so the database tests can never pass by not running)."""

import os
import pathlib
import uuid

import psycopg
import pytest
from psycopg.conninfo import make_conninfo

from tutor.config import get_settings

MIGRATIONS = pathlib.Path(__file__).resolve().parents[2] / "backend/src/main/resources/db/migration"
VERSIONS = [
    "V33__en_chapters.sql",
    "V36__tutor_chunks.sql",
    "V37__tutor_chunk_source.sql",
    "V38__en_chapter_sections.sql",
    "V73__en_photo_lessons.sql",
    "V74__en_photo_lessons_book_page.sql",
    "V75__tutor_chunk_source_manual.sql",
    "V76__en_chapter_notes_generated.sql",
    "V77__lesson_pages_review.sql",
    "V78__en_chapter_lessons.sql",
    "V79__tutor_chunk_source_lesson.sql",
    "V126__lesson_drawing_review.sql",
]


@pytest.fixture
def conn():
    settings = get_settings()
    try:
        admin = psycopg.connect(settings.psycopg_dsn, autocommit=True, connect_timeout=3)
    except psycopg.OperationalError:
        if os.environ.get("CI"):
            raise
        pytest.skip("Postgres de dezvoltare nu rulează")
    name = f"tutor_test_{uuid.uuid4().hex[:8]}"
    admin.execute(f'CREATE DATABASE "{name}"')
    connection = psycopg.connect(make_conninfo(settings.psycopg_dsn, dbname=name), autocommit=True)
    try:
        # V78 and V126 point at users (who approved a lesson or a drawing); the tutor's tests need only the key.
        connection.execute("CREATE TABLE users (id BIGINT PRIMARY KEY)")
        for version in VERSIONS:
            connection.execute((MIGRATIONS / version).read_text(encoding="utf-8"))
        # V33 seeds A1..G9; the tests add the pages of the book they talk about.
        connection.execute("DELETE FROM en_chapters")
        connection.execute(
            "INSERT INTO en_chapters (code, title, area, position) VALUES "
            "('AI', 'Mulțimea numerelor naturale', 'ALGEBRA', 1),"
            "('AIS2', 'Adunarea și scăderea', 'ALGEBRA', 2),"
            "('AIS2P2', 'Adunarea și scăderea: Scăderea', 'ALGEBRA', 3)")
        yield connection
    finally:
        connection.close()
        admin.execute(f'DROP DATABASE "{name}" WITH (FORCE)')
        admin.close()
