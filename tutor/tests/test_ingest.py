"""tutor.ingest: the transcribed pages of a folder become chunks; a dry run only reports, a real run stores them."""

from types import SimpleNamespace

import pytest

from tutor import ingest

PAGE = r"""---
source_pdf: carte.pdf
book_page: 9
---
# I. MULȚIMEA NUMERELOR NATURALE

## 1. Introducere

Textul introductiv despre mulțimea $\mathbb{N}$.

### 1.1. AXA NUMERELOR

O dreaptă cu un punct de origine.
"""


class FakeEncoder:
    """Four characters a token: no download of the real tokenizer in a test."""

    def encode(self, text):
        return [0] * (len(text) // 4)


@pytest.fixture(autouse=True)
def no_tokenizer_download(monkeypatch):
    monkeypatch.setattr(ingest.tiktoken, "get_encoding", lambda name: FakeEncoder())


def folder_with_page(tmp_path):
    (tmp_path / "p09.md").write_text(PAGE, encoding="utf-8")
    (tmp_path / "notes.txt").write_text("nu e o pagină", encoding="utf-8")
    return tmp_path


def test_an_empty_folder_is_an_error(tmp_path, capsys):
    assert ingest.main([str(tmp_path), "--dry-run"]) == 1
    assert "Niciun pNN.md" in capsys.readouterr().out


def test_a_dry_run_reports_the_chunks_and_writes_nothing(tmp_path, capsys, monkeypatch):
    monkeypatch.setattr(ingest.psycopg, "connect", lambda *a, **k: pytest.fail("a dry run never connects"))
    assert ingest.main([str(folder_with_page(tmp_path)), "--dry-run"]) == 0
    out = capsys.readouterr().out
    assert "carte.pdf: 1 pagini -> " in out
    assert "AIS1" in out
    assert "Embeddings: ~" in out
    assert "Dry-run: nu s-a scris nimic." in out


def test_a_real_run_stores_the_chunks_and_commits(tmp_path, capsys, monkeypatch):
    stored = {}

    class FakeConnection:
        committed = False

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def commit(self):
            FakeConnection.committed = True

    def fake_store(conn, documents, embedder, model, source_name):
        stored.update(documents=documents, model=model, source=source_name)
        return SimpleNamespace(inserted=len(documents), unchanged=0, removed=1, unresolved=["XYZ"])

    settings = SimpleNamespace(psycopg_dsn="postgresql://fake", embedding_model="fake-embed")
    monkeypatch.setattr(ingest, "get_settings", lambda: settings)
    monkeypatch.setattr(ingest, "embeddings", lambda s: "embedder")
    monkeypatch.setattr(ingest.psycopg, "connect", lambda dsn: FakeConnection())
    monkeypatch.setattr(ingest, "store_chunks", fake_store)

    assert ingest.main([str(folder_with_page(tmp_path))]) == 0
    out = capsys.readouterr().out
    assert FakeConnection.committed
    assert stored["source"] == "carte.pdf" and stored["model"] == "fake-embed"
    assert [d.metadata["code"] for d in stored["documents"]][0] == "AIS1"
    assert f"Scrise: {len(stored['documents'])} noi, 0 neschimbate, 1 șterse (vechi)." in out
    assert "fără pagină în LMS pentru XYZ, sărit" in out
