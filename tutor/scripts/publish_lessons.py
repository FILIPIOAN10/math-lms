"""Writes the book pages written out into the app (V73): for every lesson photo, its text (tutor.lesson_text) and the PNG
of every figure the app drew (pilot_figures_redraw.py: data/theory/redraw-all, with the comparison with the book and
the fill pass). No model is called. Students see a chapter's pages only after the teacher shows them on the chapter
page ("Arată-o elevilor"); running this again replaces the text and HIDES every chapter it wrote to (V77): the teacher
shows the text they read. A page with unread text ([?]) or a warning is marked needs_review: the chapter cannot be shown
until the teacher has read it.

Every drawing goes in (V126, tutor.lesson_pages): approved when it was compared with the book and matched, waiting for
the teacher ("Desene de aprobat" in the app) when not; until it is approved, the page sends students to the book. What
the teacher decided stays while the picture is the same; a changed picture waits for them again.

    uv run python -X utf8 scripts/publish_lessons.py --dry-run
    uv run python -X utf8 scripts/publish_lessons.py [--chapters G5,G6]
"""

import argparse
import collections
import pathlib
import sys

import psycopg

from tutor.config import get_settings
from tutor.lesson_pages import page_figures, store_page
from tutor.publish import hide_lessons

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from clean_lessons import THEORY, drawings  # noqa: E402 - the same merged drawings the clean pages show


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--redraw", default="redraw-all", help="the folder under data/theory with the drawings")
    parser.add_argument("--chapters", default="", help="only these chapter codes, comma separated")
    parser.add_argument("--dry-run", action="store_true", help="draw and count everything, write nothing")
    args = parser.parse_args()
    entries: dict[int, dict[int, dict]] = collections.defaultdict(dict)
    for (photo, number), entry in drawings(THEORY / args.redraw).items():
        entries[photo][number] = entry
    wanted = {c.strip() for c in args.chapters.split(",") if c.strip()}
    settings = get_settings()
    counts = collections.Counter()
    with psycopg.connect(settings.psycopg_dsn) as conn:
        pages = conn.execute(
            """SELECT ch.code, ch.id, p.id, t.content FROM en_chapter_photos p JOIN en_chapters ch ON ch.id = p.chapter_id
               JOIN tutor_photo_transcripts t ON t.photo_id = p.id ORDER BY ch.position, p.position""").fetchall()
        pages = [page for page in pages if not wanted or page[0] in wanted]
        conn.rollback()  # drawing takes minutes: no transaction stays open meanwhile
        found = [page_figures(transcript, entries[photo]) for _, _, photo, transcript in pages]
        for (_, _, photo, transcript), page in zip(pages, found, strict=True):
            counts += store_page(conn, photo, transcript, page)
        hide_lessons(conn, {chapter for _, chapter, _, _ in pages})
        if args.dry_run:
            conn.rollback()
        else:
            conn.commit()
    print(("(doar numărat) " if args.dry_run else "scris: ") + ", ".join(f"{k} {v}" for k, v in counts.items()))


if __name__ == "__main__":
    main()
