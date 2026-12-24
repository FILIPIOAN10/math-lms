"""A lesson page in the app's database: every drawing goes in, only an approved one reaches students (V126), and what the
teacher decided stays through a later import."""

import io

import pytest
from PIL import Image, PngImagePlugin

from tutor import figures
from tutor.lesson_pages import Picture, page_figures, same_picture, store_page
from tutor.lesson_text import Placed

TRANSCRIPT = "---\nbook_page: 144\n---\n\nTriunghiul:\n[figura 1]\nCercul:\n[figura 2]"
TEACHER = 7


def png(colour: str = "white", note: str = "") -> bytes:
    """A small picture; `note` changes the file, not what is seen."""
    info = PngImagePlugin.PngInfo()
    info.add_text("Software", note)
    out = io.BytesIO()
    Image.new("RGB", (4, 3), colour).save(out, "PNG", pnginfo=info)
    return out.getvalue()


@pytest.fixture
def photo(conn) -> int:
    conn.execute("INSERT INTO users (id) VALUES (%s)", (TEACHER,))
    return conn.execute("INSERT INTO en_chapter_photos (chapter_id, position, image_key) "
                        "SELECT id, 1, 'x.jpg' FROM en_chapters WHERE code = 'AI' RETURNING id").fetchone()[0]


def rows(conn) -> dict[int, tuple]:
    """number -> (id, status, decided_by, decided at all)"""
    return {number: rest for number, *rest in conn.execute(
        "SELECT number, id, status, decided_by, decided_at IS NOT NULL FROM en_photo_drawings ORDER BY number").fetchall()}


def decide(conn, number: int, status: str) -> None:
    conn.execute("UPDATE en_photo_drawings SET status = %s, decided_by = %s, decided_at = now() WHERE number = %s",
                 (status, TEACHER, number))


def text(conn) -> str:
    return conn.execute("SELECT markdown FROM en_photo_lessons").fetchone()[0]


# --- what goes in ---

def test_every_drawing_goes_in_and_only_one_the_check_accepted_starts_approved(conn, photo):
    counts = store_page(conn, photo, TRANSCRIPT, {1: Picture("Triunghiul ABC", png("red"), trusted=True),
                                                  2: Picture("Cercul", png("blue"), trusted=False)})

    now = rows(conn)
    assert [row[1:] for row in now.values()] == [["APPROVED", None, False], ["PENDING", None, False]]
    assert text(conn) == (f"Triunghiul:\n\n![Triunghiul ABC](desen:{now[1][0]})\n\n"
                          f"Cercul:\n\n![Cercul](desen:{now[2][0]})")
    assert conn.execute("SELECT book_page, needs_review FROM en_photo_lessons").fetchone() == (144, False)
    assert counts == {"pagini": 1, "desene aprobate": 1, "desene în așteptare": 1}


def test_a_figure_written_as_text_or_without_a_drawing_leaves_no_row(conn, photo):
    counts = store_page(conn, photo, TRANSCRIPT, {1: Placed("Tabel", text="| a |\n|---|\n| 1 |"), 2: Placed("Un cub.")})

    assert rows(conn) == {}
    assert text(conn) == "Triunghiul:\n\n| a |\n|---|\n| 1 |\n\nCercul:\n\n*(Un cub: o vezi pe pagina din carte.)*"
    assert counts == {"pagini": 1, "ca text": 1, "spre pagina din carte": 1}


# --- publishing again ---

def test_the_teachers_word_stays_while_the_picture_is_the_same(conn, photo):
    page = {1: Picture("Triunghiul ABC", png("red"), trusted=True), 2: Picture("Cercul", png("blue"), trusted=False)}
    store_page(conn, photo, TRANSCRIPT, page)
    decide(conn, 1, "REJECTED")
    decide(conn, 2, "APPROVED")
    before, when = rows(conn), conn.execute("SELECT decided_at FROM en_photo_drawings ORDER BY number").fetchall()

    counts = store_page(conn, photo, TRANSCRIPT, page)

    assert rows(conn) == before == {1: [before[1][0], "REJECTED", TEACHER, True], 2: [before[2][0], "APPROVED", TEACHER, True]}
    assert conn.execute("SELECT decided_at FROM en_photo_drawings ORDER BY number").fetchall() == when
    assert f"desen:{before[2][0]})" in text(conn)
    assert counts["hotărâri păstrate"] == 2


def test_the_same_picture_in_another_file_and_with_other_words_keeps_the_decision(conn, photo):
    store_page(conn, photo, TRANSCRIPT, {1: Picture("Triunghiul ABC", png("red", "matplotlib 3.10"), trusted=False)})
    decide(conn, 1, "APPROVED")
    before = rows(conn)

    store_page(conn, photo, TRANSCRIPT, {1: Picture("Triunghiul isoscel ABC", png("red", "matplotlib 3.11"), trusted=False)})

    assert rows(conn) == before
    assert conn.execute("SELECT description FROM en_photo_drawings").fetchone()[0] == "Triunghiul isoscel ABC"


def test_a_changed_picture_waits_for_the_teacher_even_if_the_check_accepts_it(conn, photo):
    store_page(conn, photo, TRANSCRIPT, {1: Picture("Triunghiul ABC", png("red"), trusted=True),
                                         2: Picture("Cercul", png("blue"), trusted=False)})
    decide(conn, 1, "REJECTED")
    decide(conn, 2, "APPROVED")
    old = rows(conn)
    changed = {1: Picture("Triunghiul ABC", png("green"), trusted=True), 2: Picture("Cercul", png("black"), trusted=True)}

    store_page(conn, photo, TRANSCRIPT, changed)

    now = rows(conn)
    # who decided on the picture before, and that somebody did, is still there
    assert [row[1:] for row in now.values()] == [["PENDING", TEACHER, True]] * 2
    assert now[1][0] != old[1][0]  # browsers keep a drawing by its address: a new picture has a new one
    assert f"desen:{now[1][0]})" in text(conn)

    # Publishing once more changes nothing: the check does not get to approve what the teacher has to look at again.
    store_page(conn, photo, TRANSCRIPT, changed)
    assert rows(conn) == now


def test_a_drawing_nobody_decided_on_follows_the_check(conn, photo):
    held = {1: Picture("Triunghiul ABC", png("red"), trusted=False)}
    accepted = {1: Picture("Triunghiul ABC", png("red"), trusted=True)}
    store_page(conn, photo, TRANSCRIPT, held)
    first = rows(conn)[1][0]

    store_page(conn, photo, TRANSCRIPT, accepted)
    assert rows(conn)[1] == [first, "APPROVED", None, False]
    store_page(conn, photo, TRANSCRIPT, held)
    assert rows(conn)[1] == [first, "PENDING", None, False]
    store_page(conn, photo, TRANSCRIPT, {1: Picture("Triunghiul ABC", png("green"), trusted=True)})
    assert rows(conn)[1][1:] == ["APPROVED", None, False]


def test_a_figure_no_longer_drawn_takes_its_row_with_it(conn, photo):
    store_page(conn, photo, TRANSCRIPT, {1: Picture("a", png("red"), trusted=True), 2: Picture("b", png("blue"), trusted=True)})
    store_page(conn, photo, TRANSCRIPT, {1: Picture("a", png("red"), trusted=True), 2: Placed("b", text="Tabel")})
    assert list(rows(conn)) == [1]

    store_page(conn, photo, TRANSCRIPT, {1: Placed("a"), 2: Placed("b")})
    assert rows(conn) == {}


def test_the_drawings_already_in_the_database_get_their_state_from_the_check(conn, photo):
    # V126 leaves them all waiting; the first import after it approves the ones the check accepted.
    for number, colour in ((1, "red"), (2, "blue")):
        conn.execute("INSERT INTO en_photo_drawings (photo_id, number, png) VALUES (%s, %s, %s)", (photo, number, png(colour)))
    old = rows(conn)
    assert [row[1] for row in old.values()] == ["PENDING", "PENDING"]

    store_page(conn, photo, TRANSCRIPT, {1: Picture("a", png("red"), trusted=True), 2: Picture("b", png("blue"), trusted=False)})

    assert [(row[0], row[1]) for row in rows(conn).values()] == [(old[1][0], "APPROVED"), (old[2][0], "PENDING")]


# --- drawing the page's figures (no database) ---

def test_two_files_are_the_same_picture_when_every_pixel_is():
    assert same_picture(png("red", "a"), png("red", "b"))
    assert not same_picture(png("red"), png("blue"))
    image = Image.new("RGB", (4, 3), "red")
    image.putpixel((3, 2), (254, 0, 0))
    out = io.BytesIO()
    image.save(out, "PNG")
    assert not same_picture(png("red"), out.getvalue())


def test_each_figure_of_the_page_is_drawn_left_as_text_or_left_to_the_book(monkeypatch):
    def render(figure):
        if figure == "stricat":
            raise ValueError("nu se poate desena")
        return figure.encode(), b"jpeg"

    monkeypatch.setattr(figures, "render", render)
    passed = {"check": {"ok": True}, "polish": {"matches": True}}
    entries = {
        1: {"description": "bun", "drawable": True, "figure": "unu", **passed},
        2: {"description": "altfel decât cartea", "drawable": True, "figure": "doi", "check": {"ok": True}, "polish": {"matches": False}},
        3: {"description": "tabel", "drawable": True, "figure": "trei", "as_text": "| a |", **passed},
        4: {"description": "nu iese", "drawable": True, "figure": "stricat", **passed},
        5: {"description": "poză", "drawable": False},
        9: {"description": "doar într-un avertisment", "drawable": True, "figure": "nouă", **passed},
    }

    found = page_figures("---\nbook_page: 1\n---\n<!-- warning: [figura 9] e neclară -->\n"
                         + " ".join(f"[figura {n}]" for n in (1, 2, 3, 4, 5, 6, 1)), entries)

    assert found == {1: Picture("bun", b"unu", trusted=True), 2: Picture("altfel decât cartea", b"doi", trusted=False),
                     3: Placed("tabel", text="| a |"), 4: Placed("nu iese"), 5: Placed("poză"), 6: Placed("")}
