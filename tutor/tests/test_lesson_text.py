"""A lesson page's transcript turned into what the app's reader shows: figures in place, LaTeX and Markdown it knows."""

from tutor.lesson_text import Placed, app_markdown, drawing_trusted, review_note


def test_each_figure_becomes_the_drawing_the_text_or_a_note_about_the_book_page():
    transcript = ("---\nbook_page: 12\n---\n\nTriunghiul:\n[figura 1]\nTabelul:\n[figura 2]\nȘi o poză:\n[figura 3]\n"
                  "Fără nimic:\n[figura 4]")
    figures = {1: Placed("Triunghiul ABC [dreptunghic]", drawing_id=41),
               2: Placed("Tabel", text="| a | b |\n|---|---|\n| 1 | 2 |"),
               3: Placed("Un cub din lemn")}

    text = app_markdown(transcript, figures)

    assert text == ("Triunghiul:\n\n![Triunghiul ABC  dreptunghic](desen:41)\n\nTabelul:\n\n| a | b |\n|---|---|\n| 1 | 2 |"
                    "\n\nȘi o poză:\n\n*(Un cub din lemn: o vezi pe pagina din carte.)*\n\nFără nimic:\n\n"
                    "*(O figură: o vezi pe pagina din carte.)*")


def test_a_description_that_ends_in_a_full_stop_still_reads_as_one_sentence():
    # The backend puts the same words in place of a drawing nobody approved (LessonDrawings.java).
    assert app_markdown("[figura 1]", {1: Placed("Un cub din lemn. ")}) == "*(Un cub din lemn: o vezi pe pagina din carte.)*"
    assert app_markdown("[figura 1]", {1: Placed(" . ")}) == "*(O figură: o vezi pe pagina din carte.)*"


def test_the_markdown_and_html_the_reader_does_not_know_are_turned_into_what_it_does():
    text = app_markdown("<u>**Proprietăți**</u>\n1) _Laturile opuse sunt paralele_ ($AB||CD$, $x_1 + x_2$).\n"
                        "***Atenție!*** $a_n$", {})

    assert text == "**Proprietăți**\n1) Laturile opuse sunt paralele ($AB||CD$, $x_1 + x_2$).\n**Atenție!** $a_n$"


def test_a_system_written_over_several_lines_becomes_a_display_formula():
    text = app_markdown("În final, $\\left.\\begin{aligned} & A = 54 \\\\ & DM = 6 \\end{aligned}\\right\\} "
                        "\\Rightarrow 54$\nRăspuns.", {})

    assert text.startswith("În final, $\\left.") and "$$" not in text  # on one line it stays inline
    multi = app_markdown("Deci $\\begin{aligned}\nx &= 1 \\\\\ny &= 2\n\\end{aligned}$ gata.", {})
    assert "\n\n$$\\begin{aligned}\nx &= 1 \\\\\ny &= 2\n\\end{aligned}$$\n\n" in multi


def test_the_latex_slips_of_the_transcription_are_repaired():
    text = app_markdown("($\n\n\\sphericalangle A\\equiv B$) și $(5\\\\sqrt{3})^2$ și $\\begin{array}{r@{\\,}l} a \\end{array}$"
                        " și $a\x08elong A$", {})

    assert text == "($\\sphericalangle A\\equiv B$) și $(5\\sqrt{3})^2$ și $\\begin{array}{rl} a \\end{array}$ și $a\\in A$"


# --- V77: what may reach a student without the teacher's look ---

def test_a_drawing_is_trusted_only_when_it_holds_its_marks_and_was_compared_with_the_book():
    figure = {"points": []}
    assert drawing_trusted({"drawable": True, "figure": figure, "check": {"ok": True}, "polish": {"matches": True}})
    assert not drawing_trusted({"drawable": True, "figure": figure, "check": {"ok": True}, "polish": {"matches": False}})
    assert not drawing_trusted({"drawable": True, "figure": figure, "check": {"ok": True}})  # never compared
    assert not drawing_trusted({"drawable": True, "figure": figure, "polish": {"matches": True}})  # never checked
    assert not drawing_trusted({"drawable": False, "figure": figure, "check": {"ok": True}, "polish": {"matches": True}})


def test_unread_text_or_a_warning_sends_the_page_to_the_teacher():
    assert review_note("---\nbook_page: 3\n---\n\nTotul se citește: $a^2$.") is None
    assert review_note("Avem $x = [?]$.") == "text necitit: [?]"
    note = review_note("---\nb: 1\n---\n<!-- warning: exponentul e neclar -->\nText [ ? ]")
    assert note == "text necitit: [?]; avertisment: exponentul e neclar"


def test_the_warnings_of_the_transcription_are_not_shown_in_the_lesson():
    assert app_markdown("<!-- warning: exponentul e neclar -->\nText", {}) == "Text"
