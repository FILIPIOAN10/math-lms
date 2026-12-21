"""check_db against a fake connection: what it prints for a ready database, and how it fails without pgvector or
without the tutor table. No database needed."""

import pytest

from tutor import check_db


class FakeConnection:
    def __init__(self, answers: dict[str, object]):
        self.answers = answers
        self.queries: list[str] = []

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, sql: str):
        self.queries.append(sql)
        for fragment, value in self.answers.items():
            if fragment in sql:
                return FakeCursor(value)
        raise AssertionError(f"unexpected query: {sql}")


class FakeCursor:
    def __init__(self, value):
        self.value = value

    def fetchone(self):
        return self.value


READY = {
    "SELECT 1": (1,),
    "pg_extension": ("0.8.0",),
    "<=>": (1.0,),
    "to_regclass": ("tutor_chunks",),
}


@pytest.fixture
def connect(monkeypatch):
    made: dict[str, object] = {}

    def install(answers):
        conn = FakeConnection(answers)

        def fake_connect(dsn, autocommit):
            made["dsn"] = dsn
            made["autocommit"] = autocommit
            return conn

        monkeypatch.setattr(check_db.psycopg, "connect", fake_connect)
        return conn, made

    return install


def test_a_ready_database_reports_every_check(connect, capsys):
    conn, made = connect(READY)

    check_db.main()

    out = capsys.readouterr().out
    assert "SELECT 1            -> 1" in out
    assert "pgvector extension  -> 0.8.0" in out
    assert "cosine distance     -> 1.0" in out
    assert "tutor_chunks table  -> tutor_chunks" in out
    assert made["autocommit"] is True
    assert len(conn.queries) == 4


def test_without_pgvector_it_stops_with_exit_code_1(connect, capsys):
    conn, _ = connect({**READY, "pg_extension": None})

    with pytest.raises(SystemExit) as stopped:
        check_db.main()

    assert stopped.value.code == 1
    assert "MISSING" in capsys.readouterr().out
    assert not any("<=>" in q for q in conn.queries)  # nothing more is tried


def test_without_the_tutor_table_it_says_how_to_make_it(connect, capsys):
    connect({**READY, "to_regclass": (None,)})

    check_db.main()

    assert "tutor_chunks table  -> MISSING (start the backend once" in capsys.readouterr().out
