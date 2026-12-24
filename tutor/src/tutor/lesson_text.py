"""A lesson photo's transcript as the app shows it (V73, en_photo_lessons): the LaTeX repaired, the bits of Markdown and
HTML the app's reader (frontend MarkdownText) does not know turned into ones it does, and every [figura N] replaced by
the app's drawing of it, by the figure written as text (a table, a calculation), or by a note sending the reader to
the book page. Pure text in, text out: tutor.lesson_pages writes the result, clean_lessons.py shows it.
"""

import re
from dataclasses import dataclass

from tutor.answer_check import repair_page_latex

MARKER = re.compile(r"\[\s*figura\s+(\d+)\s*\]", re.IGNORECASE)
_HEADER = re.compile(r"^---\n.*?\n---\n", re.S)
_AFTER_DOLLAR = re.compile(r"\$[ \t]*\n\s*(?=\\)")  # "($" + empty lines + "\sphericalangle A...$": one formula
_ARRAY_SPEC = re.compile(r"(\\begin\{array\}\{)([^{}]*(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}[^{}]*)*)\}")
_ARRAY_SPACING = re.compile(r"@\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}")  # {r@{\,}l}: right LaTeX, but KaTeX knows no @{...}
# A system written inline over several lines ($\left.\begin{aligned} ... \end{aligned}\right\} ...$) becomes a display.
_SYSTEM = re.compile(r"\$((?:\\left(?:\\\{|[.({\[|])?\s*)?\\begin\{(\w+\*?)\}[\s\S]+?\\end\{\2\}[^$]*)\$")
_MATH = re.compile(r"\$\$[\s\S]+?\$\$|\$[^$\n]+?\$")
_TAGS = re.compile(r"</?(?:u|b|i|em|strong|span|sup|sub|br)\b[^>]*>", re.IGNORECASE)
_UNDERSCORE_ITALIC = re.compile(r"(?<![\w\\])_([^_\n]+?)_(?!\w)")
_UNREAD = re.compile(r"\[\s*\?\s*\]")
_WARNING = re.compile(r"<!--\s*warning:\s*(.*?)\s*-->", re.S)


def drawing_trusted(entry: dict) -> bool:
    """A drawing may stand in for the book's figure without the teacher's look (V126: approved from the start, instead
    of waiting for them in the app) only when it holds its own marks (`check`) AND the second look
    compared it with the book and found the same figure (`polish`, pilot_figures_redraw.py --polish). The free checks
    alone only say the drawing agrees with itself: a right triangle can be "right" and still not be the book's."""
    return bool(entry.get("drawable") and entry.get("figure")
                and (entry.get("check") or {}).get("ok") is True
                and (entry.get("polish") or {}).get("matches") is True)


def review_note(transcript: str) -> str | None:
    """Why the teacher must read this page before any student does (V77), or None: the transcription could not read
    part of it ([?]) or warned about it."""
    body = _HEADER.sub("", transcript, count=1)
    reasons = ["text necitit: [?]"] if _UNREAD.search(body) else []
    reasons += [f"avertisment: {w.strip()}" for w in _WARNING.findall(body) if w.strip()]
    return "; ".join(reasons) or None


def readable(text: str) -> str:
    r"""The LaTeX as KaTeX can draw it: JSON-escape slips put back, "$" and its formula on one piece, "\\sqrt" escaped
    twice made "\sqrt" again, and the @{...} spacing of array columns (KaTeX has none) dropped."""
    text = _AFTER_DOLLAR.sub("$", repair_page_latex(text))
    text = re.sub(r"\\\\(?=[A-Za-z])", lambda _: "\\", text)
    return _ARRAY_SPEC.sub(lambda m: m.group(1) + _ARRAY_SPACING.sub("", m.group(2)) + "}", text)


def _outside_math(text: str, change) -> str:
    """`change` applied to the text between formulas only (a formula's _ and * are LaTeX)."""
    out, last = [], 0
    for match in _MATH.finditer(text):
        out.append(change(text[last:match.start()]))
        out.append(match.group(0))
        last = match.end()
    out.append(change(text[last:]))
    return "".join(out)


@dataclass(frozen=True)
class Placed:
    """What stands where a figure was: the app's drawing, the figure as text, or neither (the book page has it)."""

    description: str = ""
    drawing_id: int | None = None
    text: str | None = None


def _alt(description: str) -> str:
    return re.sub(r"[\[\]\n]", " ", description).strip() or "Figură"


def page_body(transcript: str) -> str:
    """What the book page says: the transcript without its header and the warnings of the transcription."""
    return _WARNING.sub("", _HEADER.sub("", transcript, count=1)).strip()


def app_markdown(transcript: str, figures: dict[int, Placed]) -> str:
    text = readable(page_body(transcript))
    text = _SYSTEM.sub(lambda m: f"\n\n$${m.group(1)}$$\n\n" if "\n" in m.group(1) else m.group(0), text)
    text = _TAGS.sub("", text)
    text = re.sub(r"\*\*\*(.+?)\*\*\*", r"**\1**", text)
    text = _outside_math(text, lambda part: _UNDERSCORE_ITALIC.sub(r"\1", part))

    def place(match: re.Match) -> str:
        figure = figures.get(int(match.group(1)))
        if figure is not None and figure.drawing_id is not None:
            return f"\n\n![{_alt(figure.description)}](desen:{figure.drawing_id})\n\n"
        if figure is not None and figure.text:
            return f"\n\n{readable(figure.text).strip()}\n\n"
        # The backend puts the same words in place of a drawing nobody approved (LessonDrawings.java).
        what = re.sub(r"[.\s]+$", "", figure.description.strip()) if figure is not None else ""
        return f"\n\n*({what or 'O figură'}: o vezi pe pagina din carte.)*\n\n"

    text = MARKER.sub(place, text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()
