"""A lesson page in the app's database: the drawings of its figures (en_photo_drawings) and its text pointing at them
(en_photo_lessons). scripts/publish_lessons.py goes through every lesson photo with it.

Every figure the app can draw goes in with its state (V126). One the automatic check accepted (drawing_trusted) comes in
approved; any other waits for the teacher, who compares it with the book page in the app ("Desene de aprobat"), and until
then the app points students at the book. From the moment a person decided about a figure, only a person does: publishing
the same picture again keeps their word, a changed picture waits for them again, whatever the check says about it.
"""

import collections
import io
import re
from dataclasses import dataclass

import psycopg
from PIL import Image

from tutor import figures
from tutor.lesson_text import MARKER, Placed, app_markdown, drawing_trusted, page_body, review_note
from tutor.store import scalar


@dataclass(frozen=True)
class Picture:
    """The app's drawing of a figure; `trusted`: the automatic check found it the same as the book's."""

    description: str
    png: bytes
    trusted: bool


def page_figures(transcript: str, entries: dict[int, dict]) -> dict[int, Picture | Placed]:
    """Every [figura N] of the page: drawn, or what stands in its place (its text, or nothing: the book page has it).
    `entries`: the page's figures as redrawn (data/theory/redraw-all), by number. Slow, and touches no database."""
    found: dict[int, Picture | Placed] = {}
    for number in dict.fromkeys(int(n) for n in MARKER.findall(page_body(transcript))):
        entry = entries.get(number) or {}
        description = str(entry.get("description") or "")
        if entry.get("as_text"):
            found[number] = Placed(description, text=entry["as_text"])
            continue
        found[number] = Placed(description)
        if entry.get("drawable") and entry.get("figure"):
            try:
                found[number] = Picture(description, figures.render(entry["figure"])[0], drawing_trusted(entry))
            except Exception:  # noqa: BLE001 - left to the book page
                pass
    return found


def same_picture(one: bytes, other: bytes) -> bool:
    """Pixel by pixel: the file itself also holds the version of the library that drew it."""
    if one == other:
        return True
    with Image.open(io.BytesIO(one)) as a, Image.open(io.BytesIO(other)) as b:
        return a.size == b.size and a.convert("RGBA").tobytes() == b.convert("RGBA").tobytes()


def _store_drawings(conn: psycopg.Connection, photo: int, pictures: dict[int, Picture],
                    counts: collections.Counter) -> dict[int, int]:
    """The page's drawings as they are now: figure number -> id. A picture that changed gets a new id, because browsers
    keep a drawing by its address."""
    # Locked: an answer the teacher gives meanwhile waits for the new state instead of being written over.
    old = {row[0]: row[1:] for row in conn.execute(
        "SELECT number, id, png, decided_by, decided_at FROM en_photo_drawings WHERE photo_id = %s FOR UPDATE", (photo,))}
    ids: dict[int, int] = {}
    for number, picture in pictures.items():
        before, png, decided_by, decided_at = old.get(number) or (None, None, None, None)
        checked = "APPROVED" if picture.trusted else "PENDING"
        if before is not None and same_picture(png, picture.png):
            status = scalar(conn.execute(
                "UPDATE en_photo_drawings SET description = %s, status = CASE WHEN decided_at IS NULL THEN %s ELSE status END "
                "WHERE id = %s RETURNING status", (picture.description, checked, before)))
            ids[number] = before
            if decided_at is not None and status != "PENDING":
                counts["hotărâri păstrate"] += 1
        else:
            status = checked if decided_at is None else "PENDING"
            conn.execute("DELETE FROM en_photo_drawings WHERE id = %s", (before,))
            ids[number] = scalar(conn.execute(
                "INSERT INTO en_photo_drawings (photo_id, number, description, png, status, decided_by, decided_at) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id",
                (photo, number, picture.description, picture.png, status, decided_by, decided_at)))
        counts[{"APPROVED": "desene aprobate", "REJECTED": "desene respinse"}.get(status, "desene în așteptare")] += 1
    conn.execute("DELETE FROM en_photo_drawings WHERE photo_id = %s AND id <> ALL(%s::bigint[])", (photo, list(ids.values())))
    return ids


def store_page(conn: psycopg.Connection, photo: int, transcript: str,
               found: dict[int, Picture | Placed]) -> collections.Counter:
    """Writes one page: its drawings, then its text with a link to each of them. Does not commit: the caller decides.
    Returns what it did, counted."""
    counts = collections.Counter({"pagini": 1})
    ids = _store_drawings(conn, photo, {n: f for n, f in found.items() if isinstance(f, Picture)}, counts)
    placed = {n: Placed(f.description, drawing_id=ids[n]) if isinstance(f, Picture) else f for n, f in found.items()}
    for figure in placed.values():
        if figure.drawing_id is None:
            counts["ca text" if figure.text else "spre pagina din carte"] += 1
    page_number = re.search(r"^book_page:\s*(\d+)", transcript, re.M)  # V74: "pagina N" links find it
    note = review_note(transcript)
    if note:
        counts["de revizuit"] += 1
    conn.execute(
        "INSERT INTO en_photo_lessons (photo_id, markdown, book_page, needs_review, review_note) "
        "VALUES (%s, %s, %s, %s, %s) ON CONFLICT (photo_id) DO UPDATE SET markdown = EXCLUDED.markdown, "
        "book_page = EXCLUDED.book_page, needs_review = EXCLUDED.needs_review, "
        "review_note = EXCLUDED.review_note, updated_at = now()",
        (photo, app_markdown(transcript, placed), int(page_number.group(1)) if page_number else None, note is not None, note))
    return counts
