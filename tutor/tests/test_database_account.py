"""In production the tutor signs in to the database with its own account, which reaches the lessons and nothing about
people (backend/src/main/resources/db/tutor-account.sql). Here the tutor's own code runs with exactly those rights, on the
whole real schema: a statement that needs a right the file does not give fails here, not on the server."""

import contextlib
import os
import pathlib
import re
import uuid

import psycopg
import pytest
from conftest import MIGRATIONS
from langchain_core.embeddings import DeterministicFakeEmbedding
from psycopg.conninfo import make_conninfo
from test_lesson_pages import TRANSCRIPT, png
from test_store import doc
from test_store_lesson import DRAFT, review

from tutor.api import record_failed_usage
from tutor.config import Settings, get_settings
from tutor.help_chain import DbRetriever
from tutor.lesson_index import index_lessons
from tutor.lesson_pages import Picture, store_page
from tutor.publish import publish_notes
from tutor.retrieval import STRATEGIES, search, slot_baseline
from tutor.similar_index import index_similar
from tutor.solver import SolveError
from tutor.store import store_chunks
from tutor.store_lesson import store_lesson

TUTOR = pathlib.Path(__file__).resolve().parents[1]
RIGHTS = MIGRATIONS.parent / "tutor-account.sql"
EMBEDDINGS = DeterministicFakeEmbedding(size=1536)
MODEL = "fake"


@pytest.fixture(scope="module")
def database():
    """(the owner's connection, the tutor account's DSN). The account belongs to the whole server, so here it gets a name
    of its own and goes away with the database."""
    settings = get_settings()
    try:
        admin = psycopg.connect(settings.psycopg_dsn, autocommit=True, connect_timeout=3)
    except psycopg.OperationalError:
        if os.environ.get("CI"):
            raise
        pytest.skip("Postgres de dezvoltare nu rulează")
    name = f"tutor_test_{uuid.uuid4().hex[:8]}"
    admin.execute(f'CREATE DATABASE "{name}"')
    owner = psycopg.connect(make_conninfo(settings.psycopg_dsn, dbname=name), autocommit=True)
    try:
        for migration in sorted(MIGRATIONS.glob("V*.sql"), key=lambda p: int(re.match(r"V(\d+)", p.name).group(1))):
            owner.execute(migration.read_text(encoding="utf-8"))
        owner.execute(f"CREATE ROLE {name} LOGIN PASSWORD 'test'")
        owner.execute(RIGHTS.read_text(encoding="utf-8").replace("mathlms_tutor", name))
        for code, title, position in (("AI", "Mulțimea numerelor naturale", 101), ("AIS2", "Adunarea și scăderea", 102)):
            owner.execute("INSERT INTO en_chapters (code, title, area, position) VALUES (%s, %s, 'ALGEBRA', %s) "
                          "ON CONFLICT DO NOTHING", (code, title, position))
        yield owner, make_conninfo(settings.psycopg_dsn, dbname=name, user=name, password="test")
    finally:
        owner.close()
        admin.execute(f'DROP DATABASE "{name}" WITH (FORCE)')
        admin.execute(f"DROP ROLE IF EXISTS {name}")
        admin.close()


@pytest.fixture
def owner(database):
    return database[0]


@pytest.fixture
def tutor(database):
    with psycopg.connect(database[1], autocommit=True) as conn:
        yield conn


def test_a_chapter_is_built_and_its_page_written(tutor):
    documents = [doc("AIS2", "## Adunarea\n\nAdunarea este comutativă.", page=9)]
    store_chunks(tutor, documents, EMBEDDINGS, MODEL, "book.pdf")
    changed = [doc("AIS2", "## Adunarea\n\nAdunarea este asociativă.", page=9)]

    assert store_chunks(tutor, changed, EMBEDDINGS, MODEL, "book.pdf").removed == 1
    assert publish_notes(tutor, changed).updated == ["AIS2"]


def test_a_lesson_page_is_written_again_with_another_drawing(owner, tutor):
    photo = owner.execute("INSERT INTO en_chapter_photos (chapter_id, position, image_key) "
                          "SELECT id, 1, 'x.jpg' FROM en_chapters WHERE code = 'AI' RETURNING id").fetchone()[0]

    for colour in ("white", "white", "black"):  # new, the same, changed
        store_page(tutor, photo, TRANSCRIPT, {1: Picture("un triunghi", png(colour), trusted=True)})
    store_page(tutor, photo, TRANSCRIPT, {})  # no longer drawn

    assert tutor.execute("SELECT count(*) FROM en_photo_drawings").fetchone()[0] == 0


def test_a_draft_is_stored_and_once_approved_indexed_and_found(owner, tutor):
    assert store_lesson(tutor, DRAFT, review()) == "written"
    assert store_lesson(tutor, DRAFT, review()) == "written"
    owner.execute("UPDATE en_chapter_lessons SET status = 'approved'")
    owner.execute("UPDATE en_chapters SET lesson_published = TRUE WHERE code = 'AIS2'")

    assert index_lessons(tutor, EMBEDDINGS, MODEL).inserted > 0

    for strategy in STRATEGIES:
        search(tutor, strategy, "Adunarea numerelor", EMBEDDINGS, only_under="AI")
    slot_baseline(tutor, "I.1", 4)
    found = DbRetriever(lambda: contextlib.nullcontext(tutor), EMBEDDINGS, 4, max_distance=2.0)("Adunarea", None)
    assert found.passages


def test_the_similar_exercises_are_indexed_from_the_statements(owner, tutor):
    chapter = owner.execute("SELECT id FROM en_chapters WHERE code = 'AI'").fetchone()[0]
    example = owner.execute("INSERT INTO en_chapter_examples (chapter_id, position, statement, solution) "
                            "VALUES (%s, 1, 'Calculează $2 + 3$.', '$5$') RETURNING id", (chapter,)).fetchone()[0]
    index_similar(tutor, EMBEDDINGS, MODEL)
    owner.execute("UPDATE en_chapter_examples SET statement = 'Calculează $2 + 4$.' WHERE id = %s", (example,))

    report = index_similar(tutor, EMBEDDINGS, MODEL)

    assert (report.inserted, report.removed) == (1, 1)


def test_the_cost_of_a_failed_answer_is_written_down(owner, database):
    dsn = "postgresql+psycopg://" + "{user}:{password}@{host}:{port}/{dbname}".format(
        **{"host": "localhost", "port": "5432", **psycopg.conninfo.conninfo_to_dict(database[1])})

    record_failed_usage(Settings(_env_file=None, database_url=dsn), "TUTOR_TEST", SolveError("nu s-a putut", 10, 5))

    assert owner.execute("SELECT input_tokens FROM ai_usage WHERE feature = 'TUTOR_TEST'").fetchone() == (10,)


@pytest.mark.parametrize("sql", ["SELECT email FROM users", "SELECT body FROM messages", "SELECT score FROM quiz_attempts",
                                 "SELECT * FROM quiz_items", "UPDATE en_chapters SET title = 'x'", "DELETE FROM en_chapters"])
def test_nothing_about_people_and_nothing_more_than_it_needs(tutor, sql):
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        tutor.execute(sql)


# --- every statement written in the code, also those no test above reaches ---

CODE = [*sorted((TUTOR / "src/tutor").glob("*.py")), TUTOR / "scripts/publish_lessons.py"]
STATEMENTS = {
    "SELECT": r"\b(?:FROM|JOIN)\s+([a-z_]+)",
    "INSERT": r"\bINSERT INTO ([a-z_]+)",
    "UPDATE": r"\bUPDATE ([a-z_]+)\s+SET\b|\bINSERT INTO ([a-z_]+)(?:(?!INSERT INTO).){0,900}?\bDO UPDATE\b",
    "DELETE": r"\bDELETE FROM ([a-z_]+)",
}


@pytest.mark.parametrize("right", STATEMENTS)
def test_every_table_the_code_names_is_open_for_what_it_does_there(owner, tutor, right):
    tables = {row[0] for row in owner.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")}
    text = "\n".join(re.sub(r'"\s*\n\s*f?"', "", path.read_text(encoding="utf-8")) for path in CODE)
    named = {name for match in re.finditer(STATEMENTS[right], text, re.S) for name in match.groups() if name} & tables
    check = "has_table_privilege" if right == "DELETE" else "has_any_column_privilege"

    assert named, "the search no longer finds the code's SQL"
    assert sorted(t for t in named if not tutor.execute(f"SELECT {check}(%s, %s)", (t, right)).fetchone()[0]) == []
