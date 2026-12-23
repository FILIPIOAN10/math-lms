"""Figures drawn by our code from the coordinates the model gives, and the free checks that they match the statement."""

import io

import numpy as np
import pytest
from matplotlib.patches import Arc
from matplotlib.path import Path
from matplotlib.transforms import Bbox

from tutor import figures


def P(name, x, y, z="0"):
    return {"name": name, "x": x, "y": y, "z": z}


def S(a, b, hidden=False):
    return {"a": a, "b": b, "hidden": hidden}


def plane(points, segments, marks=(), circles=()):
    return {"type": "plane", "points": points, "segments": segments, "circles": list(circles), "functions": [],
            "marks": list(marks)}


EQUILATERAL = plane([P("A", "3", "3*sqrt(3)"), P("B", "0", "0"), P("C", "6", "0"), P("D", "3", "0")],
                    [S("A", "B"), S("B", "C"), S("C", "A"), S("A", "D")],
                    [{"kind": "right_angle", "points": ["A", "D", "C"], "text": ""},
                     {"kind": "length", "points": ["B", "C"], "text": "6 cm"},
                     {"kind": "angle", "points": ["A", "B", "C"], "text": "60^\\circ"},
                     {"kind": "length", "points": ["A", "D"], "text": "3\\sqrt{3}"}])


def test_a_true_figure_passes_every_check():
    result = figures.check(EQUILATERAL, "Triunghiul echilateral $ABC$ are $BC = 6\\text{ cm}$ și $AD \\perp BC$.")

    assert result == {"ok": True, "problems": [], "warnings": []}


def test_a_length_written_on_the_figure_must_be_the_real_one():
    wrong = {**EQUILATERAL, "marks": [{"kind": "length", "points": ["A", "B"], "text": "5"}]}

    result = figures.check(wrong, "Triunghiul $ABC$.")

    assert not result["ok"] and "AB scrie 5" in result["problems"][0]


def test_the_lengths_and_angles_of_the_statement_must_hold_in_the_coordinates():
    statement = "În $\\triangle ABC$, $AB = BC = 7$ și $m(\\sphericalangle ABC) = 60^\\circ$."

    problems = figures.check(EQUILATERAL, statement)["problems"]

    assert any("AB = 7" in p for p in problems) and any("BC = 7" in p for p in problems)
    assert not any("ABC" in p for p in problems)  # the 60 degrees are right


def test_a_right_angle_mark_must_be_a_right_angle():
    wrong = {**EQUILATERAL, "marks": [{"kind": "right_angle", "points": ["A", "B", "C"], "text": ""}]}

    assert "nu e de 90°" in figures.check(wrong, "")["problems"][0]


def test_a_named_point_missing_from_the_figure_is_a_warning_but_the_circle_name_is_not_a_point():
    result = figures.check(EQUILATERAL, "Fie $M$ mijlocul lui $AB$ și cercul $\\mathcal{C}(O, r)$.")

    assert result["warnings"] == ["puncte din enunț care lipsesc din figură: M, O"]


def test_segments_ticked_alike_must_be_equal():
    isosceles = plane([P("A", "3", "5"), P("B", "0", "0"), P("C", "6", "0"), P("M", "3", "0")],
                      [S("A", "B"), S("A", "C"), S("B", "C"), S("A", "M")],
                      [{"kind": "ticks", "points": ["A", "B"], "text": "1"},
                       {"kind": "ticks", "points": ["A", "C"], "text": "1"},
                       {"kind": "ticks", "points": ["B", "M"], "text": "2"},
                       {"kind": "ticks", "points": ["M", "C"], "text": "2"}])
    wrong = {**isosceles, "marks": [{"kind": "ticks", "points": ["A", "B"], "text": "1"},
                                    {"kind": "ticks", "points": ["B", "C"], "text": "1"}]}

    assert figures.check(isosceles, "")["ok"]
    assert figures.check(wrong, "")["problems"] == ["AB și BC sunt marcate egale, dar au lungimi diferite"]
    assert figures.render(isosceles)[0].startswith(b"\x89PNG")


def test_a_diagonal_value_is_written_along_the_diagonal(monkeypatch):
    square = plane([P("A", "0", "0"), P("B", "6", "0"), P("C", "6", "6"), P("D", "0", "6")],
                   [S("A", "B"), S("B", "C"), S("C", "D"), S("D", "A"), S("A", "C"), S("B", "D")],
                   [{"kind": "length", "points": ["A", "C"], "text": "6\\sqrt{2}"},
                    {"kind": "length", "points": ["D", "A"], "text": "a"}])
    written = []
    real_text = figures.plt.Axes.text

    def spy(self, x, y, s, *args, **kwargs):
        written.append((s, kwargs.get("rotation", 0)))
        return real_text(self, x, y, s, *args, **kwargs)

    monkeypatch.setattr(figures.plt.Axes, "text", spy)
    figures.render(square)

    rotations = dict(written)
    assert rotations["$6\\sqrt{2}$"] == 45  # along the diagonal
    assert rotations["$a$"] == 0  # a single letter stays upright, even on a vertical side


def test_lesson_figures_draw_arcs_regions_round_solids_and_unit_marks():
    sector = plane([P("O", "0", "0"), P("A", "4", "0"), P("B", "2", "2*sqrt(3)")], [],
                   circles=[{"center": "O", "through": "A"}])
    sector["arcs"] = [{"center": "O", "start": "A", "end": "B", "sector": True, "shaded": True}]
    sector["regions"] = [{"points": ["O", "A", "B"], "hatched": True}]
    cylinder = {"type": "solid", "points": [P("O", "0", "0"), P("A", "3", "0"), P("O'", "0", "0", "6"),
                                            P("A'", "3", "0", "6")],
                "segments": [S("A", "A'"), S("O", "O'", True)], "functions": [], "marks": [],
                "circles": [{"center": "O", "through": "A", "back_hidden": True}, {"center": "O'", "through": "A'"}]}
    plane_xy = {"type": "graph", "units": True, "points": [P("O", "0", "0"), P("A", "2", "3")], "segments": [],
                "circles": [], "functions": [], "marks": []}

    for figure in (sector, cylinder, plane_xy):
        assert figures.check(figure, "")["ok"]
        assert figures.render(figure)[0].startswith(b"\x89PNG")


def test_a_round_solid_is_seen_from_the_front_so_its_bases_are_level_ellipses():
    cylinder = {"type": "solid", "points": [P("O", "0", "0"), P("A", "3", "0")], "segments": [], "functions": [],
                "marks": [], "circles": [{"center": "O", "through": "A"}]}
    space = {"O": np.zeros(3), "A": np.array([3.0, 0.0, 0.0])}

    assert figures._best_projection(cylinder, space) == (90.0, 0.35)


def test_number_lines_and_venn_diagrams_draw():
    line = {"type": "numberline", "points": [P("-2", "-2", "0"), P("\\sqrt{2}", "sqrt(2)", "0")], "segments": [],
            "circles": [], "functions": [], "marks": [],
            "intervals": [{"from": "-2", "to": "oo", "from_closed": True, "to_closed": False, "label": "[-2, \\infty)"}]}
    venn = {"type": "venn", "points": [], "segments": [], "circles": [], "functions": [], "marks": [],
            "venn": {"sets": ["A", "B"], "shade": ["A-B", "AnB"], "elements": [{"part": "AnB", "text": "3"}]}}
    backwards = {**line, "intervals": [{"from": "3", "to": "-2", "from_closed": True, "to_closed": True}]}

    for figure in (line, venn):
        assert figures.check(figure, "")["ok"]
        assert figures.render(figure)[0].startswith(b"\x89PNG")
    assert "capetele inversate" in figures.check(backwards, "")["problems"][0]
    assert not figures.check({**venn, "venn": {"sets": ["A"], "shade": []}}, "")["ok"]


def test_an_arc_goes_counterclockwise_from_start_towards_end():
    ring = figures._circle3d(np.zeros(3), np.array([2.0, 0.0, 0.0]), np.array([0.0, 5.0, 0.0]))

    assert np.allclose(ring[0], [2, 0, 0]) and np.allclose(ring[-1], [0, 2, 0], atol=1e-9)
    assert all(np.isclose(np.linalg.norm(p), 2) for p in ring)


def test_helper_points_are_not_drawn_and_label_points_have_no_dot(monkeypatch):
    lines = plane([P("_a1", "-5", "2") | {"style": "helper"}, P("_a2", "5", "2") | {"style": "helper"},
                   P("a", "5.6", "2") | {"style": "label"}, P("M_AB", "0", "0")], [S("_a1", "_a2")])
    written = []
    real_text = figures.plt.Axes.text
    monkeypatch.setattr(figures.plt.Axes, "text",
                        lambda self, x, y, s, *a, **k: written.append(s) or real_text(self, x, y, s, *a, **k))

    figures.render(lines)

    assert sorted(written) == ["$M_{AB}$", "$a$"]  # no "_a1"; the subscript AB is one subscript


def test_an_arc_that_starts_at_its_centre_or_a_two_corner_region_is_a_problem():
    bad = plane([P("O", "0", "0"), P("A", "1", "0")], [])
    bad["arcs"] = [{"center": "O", "start": "O", "end": "A"}]
    bad["regions"] = [{"points": ["O", "A"]}]

    assert len(figures.check(bad, "")["problems"]) == 2


def test_unreadable_coordinates_are_a_problem_and_code_is_never_evaluated():
    bad = plane([P("A", "__import__('os')", "0"), P("B", "1", "0")], [S("A", "B")])

    assert not figures.check(bad, "")["ok"]
    assert figures.parse("exp(1)") is None


def test_the_drawing_is_a_png_for_people_and_a_jpeg_for_the_model():
    png, jpeg = figures.render(EQUILATERAL)

    assert png.startswith(b"\x89PNG") and jpeg.startswith(b"\xff\xd8\xff")


def test_a_graph_and_a_solid_draw_too():
    graph = {"type": "graph", "points": [P("A", "Rational(1,2)", "0"), P("B", "0", "-1")], "segments": [],
             "circles": [], "functions": [{"expr": "2*x-1", "x_from": "-1", "x_to": "2", "label": "G_f"}], "marks": []}
    pyramid = {"type": "solid", "points": [P("A", "0", "0"), P("B", "6", "0"), P("C", "6", "6"), P("D", "0", "6"),
                                           P("V", "3", "3", "4")],
               "segments": [S("A", "B"), S("B", "C"), S("C", "D", True), S("D", "A", True), S("V", "A"), S("V", "B"),
                            S("V", "C"), S("V", "D", True)], "circles": [], "functions": [], "marks": []}

    assert figures.render(graph)[0].startswith(b"\x89PNG")
    assert figures.render(pyramid)[0].startswith(b"\x89PNG")


def test_a_solid_is_drawn_from_a_view_where_no_edge_lies_on_another():
    # A pool 12 x 8 x 2.5: in the textbook view the hidden edge DC falls exactly on the top edge A'B'.
    names = {"A": ("0", "0", "0"), "B": ("12", "0", "0"), "C": ("12", "8", "0"), "D": ("0", "8", "0"),
             "A'": ("0", "0", "5/2"), "B'": ("12", "0", "5/2"), "C'": ("12", "8", "5/2"), "D'": ("0", "8", "5/2")}
    box = {"type": "solid", "points": [P(n, *xyz) for n, xyz in names.items()], "circles": [], "functions": [],
           "marks": [], "segments": [S("A", "B"), S("B", "C"), S("C", "D", True), S("D", "A", True), S("A'", "B'"),
                                     S("B'", "C'"), S("C'", "D'"), S("D'", "A'"), S("A", "A'"), S("B", "B'"),
                                     S("C", "C'"), S("D", "D'", True)]}
    space = {n: np.array([float(figures.parse(v)) for v in xyz]) for n, xyz in names.items()}

    textbook = figures._project(space, 40, 0.5)
    chosen = figures._best_view(box, space)

    assert figures.view_issues(box, space, textbook) > 0
    assert figures.view_issues(box, space, chosen) == 0


def test_a_power_tower_on_a_figure_is_refused_before_anything_computes_it():
    """Health audit 2026-11-19 M1: the same 9^9^9 as an answer must not hang the figure check either."""
    import time

    started = time.monotonic()
    assert figures.parse("9^9^9") is None
    assert figures.parse("x^9^9^9", allow_x=True) is None
    assert time.monotonic() - started < 3
    assert figures.parse("4*sqrt(3)") == 4 * figures.sympy.sqrt(3)
    assert figures.parse("x^2", allow_x=True) == figures.sympy.Symbol("x") ** 2


# --- What is written on a drawing can be read ---


@pytest.fixture
def drawn(monkeypatch):
    """Draws a figure and gives back its axes, still open, so a test can look at every line and text on it."""
    kept, close = [], figures.plt.close
    monkeypatch.setattr(figures.plt, "close", kept.append)

    def draw(figure):
        figures.render(figure)
        return kept[-1].axes[0]

    yield draw
    for page in kept:
        close(page)


def written(ax) -> list[str]:
    return [t.get_text() for t in ax.texts if t.get_text()]


def ink(ax, *parts) -> np.ndarray:
    """The pixels that these parts of the drawing make dark, with everything else hidden."""
    for part in [*ax.lines, *ax.patches, *ax.texts]:
        part.set_visible(any(part is p for p in parts))
    page = io.BytesIO()
    ax.figure.savefig(page, format="rgba", facecolor="white", bbox_inches=Bbox([[-1, -1], [6, 5]]))
    pixels = np.frombuffer(page.getvalue(), np.uint8).reshape(-1, round(7 * ax.figure.dpi), 4)
    return pixels[..., :3].mean(axis=2) < 150


def unreadable(ax) -> list[str]:
    """The texts with a letter on a line or on another text."""
    texts = [t for t in ax.texts if t.get_text()]
    axes = [t for t in ax.texts if not t.get_text()]  # matplotlib keeps the arrow of an axis as an empty text
    lines = ink(ax, *ax.lines, *ax.patches, *axes)
    letters = [ink(ax, t) for t in texts]
    return [t.get_text() for t, mine in zip(texts, letters, strict=True)
            if (mine & lines).any() or any((mine & other).any() for other in letters if other is not mine)]


def L(name, x, y, z="0"):
    return P(name, x, y, z) | {"style": "label"}


def H(name, x, y, z="0"):
    return P(name, x, y, z) | {"style": "helper"}


def length(a, b, text):
    return {"kind": "length", "points": [a, b], "text": text}


def angle(a, v, b, text):
    return {"kind": "angle", "points": [a, v, b], "text": text}


def test_a_name_in_latex_is_written_as_math(drawn):
    ax = drawn(plane([P("\\sqrt{2}", "0", "0"), L("-\\frac{3}{2}", "4", "1"), L("A \\in d", "2", "3"),
                      H("_end", "5", "0")], [S("\\sqrt{2}", "_end")]))

    assert sorted(written(ax)) == ["$-\\frac{3}{2}$", "$A \\in d$", "$\\sqrt{2}$"]


def test_words_keep_the_spaces_that_math_mode_drops():
    assert figures._label("AB și AC=catete") == "$AB\\text{ și }AC=\\text{catete}$"
    assert figures._label("numere negative (\\mathbb{Z}_-)") == "$\\text{numere negative }(\\mathbb{Z}_-)$"
    assert figures._label("AB = AC") == "$AB = AC$"
    assert figures._label("catetă") == "$catetă$"  # one word has no space to lose


def test_only_a_quantity_has_a_unit():
    assert figures._label("3\\sqrt{3} cm") == "$3\\sqrt{3}$ cm"
    assert figures._label("12cm") == "$12$ cm"
    assert figures._label("u.m.") == "u.m."  # "unitate de măsură", not "u." metres
    assert figures._label("l_m") == "$l_m$"
    assert figures._label("m") == "$m$"  # a line called m


def test_a_decimal_comma_has_no_space_after_it_and_a_pair_does():
    assert figures._label("-0,8(4)") == "$-0{,}8(4)$"
    assert figures._label("A(-2,18)") == "$A(-2,18)$"


def test_labels_written_alike_are_all_drawn(drawn):
    # "+" at the end of both axes, and the same number on each of them.
    ax = drawn(plane([L("+", "5", "0.4"), L("+ ", "-0.4", "5"), L("1", "1", "-0.4"), L("1", "-0.4", "1"),
                      H("_o", "0", "0"), H("_x", "5", "0"), H("_y", "0", "5")], [S("_o", "_x"), S("_o", "_y")]))

    assert sorted(written(ax)) == ["$+$", "$+$", "$1$", "$1$"]


def test_two_points_written_alike_are_two_points(drawn):
    # A cylinder cut open shows A' at both ends; the second one is told apart by its braces only.
    sheet = plane([P("A", "0", "0"), P("A_1", "6", "0"), P("A'", "0", "4"), P("{A'}", "6", "4")],
                  [S("A", "A'"), S("A_1", "{A'}")],
                  [{"kind": "right_angle", "points": ["A_1", "A", "A'"], "text": ""}])

    ax = drawn(sheet)

    sides = [line.get_xydata().tolist() for line in ax.lines if len(line.get_xydata()) == 2]
    assert sides == [[[0, 0], [0, 4]], [[6, 0], [6, 4]]]
    assert {"$A'$", "${A'}$"} <= set(written(ax))
    assert figures.check(sheet, "")["ok"]


def test_a_name_that_only_the_code_uses_is_never_written(drawn):
    ax = drawn(plane([P("O", "0", "0"), L("_O_label", "1", "1"), P("_foot", "2", "0")], []))

    assert written(ax) == ["$O$"]


def test_the_length_of_a_side_with_a_point_on_it_stands_on_a_bracket(drawn):
    # Written next to the side, "12 cm" would read as the length of DC.
    isosceles = plane([P("A", "6", "8"), P("B", "0", "0"), P("C", "12", "0"), P("D", "6", "0")],
                      [S("A", "B"), S("B", "C"), S("C", "A"), S("A", "D")],
                      [length("B", "C", "12 cm"), length("A", "B", "10 cm")])

    ax = drawn(isosceles)

    brackets = [line.get_xydata() for line in ax.lines if len(line.get_xydata()) == 4]
    assert len(brackets) == 1  # no point lies on AB
    assert sorted({x for x, _ in brackets[0]}) == [0, 12] and max(y for _, y in brackets[0]) < 0
    x, y = next(t.get_position() for t in ax.texts if t.get_text() == "$12$ cm")
    assert x == pytest.approx(6) and y < min(y for _, y in brackets[0])
    assert unreadable(ax) == []


def test_the_length_of_a_diagonal_with_a_point_on_it_names_the_diagonal(drawn):
    # Inside the figure there is no room for a bracket, and "18 cm" alone would read as the length of AO.
    rectangle = plane([P("A", "0", "0"), P("B", "9*sqrt(3)", "0"), P("C", "9*sqrt(3)", "9"), P("D", "0", "9"),
                       P("O", "9*sqrt(3)/2", "9/2")],
                      [S("A", "B"), S("B", "C"), S("C", "D"), S("D", "A"), S("A", "C"), S("B", "D")],
                      [length("A", "C", "18 cm")])

    ax = drawn(rectangle)

    assert "$AC = 18$ cm" in written(ax) and "$18$ cm" not in written(ax)
    assert unreadable(ax) == []


def test_a_graph_names_its_axes_once_and_writes_each_number_once(drawn):
    # The figure brings its own x, y, O and the numbers it wants seen; the axes used to add them again.
    graph = {"type": "graph", "units": True, "segments": [], "circles": [], "functions": [], "marks": [],
             "points": [P("A", "1", "2"), L("x", "4", "-0.4"), L("y", "0.4", "3"), L("O", "0", "0"),
                        L("1", "1", "-0.5"), L("2", "-0.5", "2")]}

    ax = drawn(graph)

    count = {text: written(ax).count(text) for text in ("$x$", "$y$", "$O$", "$1$", "$2$")}
    assert count == {"$x$": 1, "$y$": 1, "$O$": 1, "$1$": 2, "$2$": 2}  # a number once on each axis
    assert unreadable(ax) == []


def test_a_text_that_touches_nothing_stays_at_its_usual_place(drawn):
    ax = drawn(EQUILATERAL)

    place = {t.get_text(): t.get_position() for t in ax.texts}
    assert place["$A$"] == pytest.approx((3, 3 * 3 ** 0.5 + 0.055 * 6))  # straight above the top corner
    assert unreadable(ax) == []


RIGHT_TRIANGLE = plane([P("A", "0", "0"), P("B", "5*sqrt(3)", "0"), P("C", "0", "15")],
                       [S("A", "B"), S("B", "C"), S("C", "A")],
                       [angle("A", "C", "B", "30^\\circ"), length("A", "C", "15 cm")])
TWO_TRIANGLES = plane([P("M", "0.9", "11"), P("N", "0", "6"), P("P", "3.9", "6"), P("A", "0.6", "3.4"),
                       P("B", "0", "0"), P("C", "2.6", "0")],
                      [S("M", "N"), S("N", "P"), S("P", "M"), S("A", "B"), S("B", "C"), S("C", "A")],
                      [length("M", "P", "x cm"), length("A", "C", "y cm"), angle("P", "N", "M", "80°"),
                       angle("N", "M", "P", "40°"), angle("C", "B", "A", "80°"), angle("B", "A", "C", "40°")])
MANY_ARCS = plane([P("O", "0", "0"), P("A", "-24/5", "7/5"), P("B", "3", "-4"), P("C", "-3", "-4"), P("D", "4", "3"),
                   H("_A", "-132/25", "77/50"), H("_B", "33/10", "-22/5"), H("_C", "-33/10", "-22/5"),
                   H("_D", "22/5", "33/10")],
                  [S("O", "A"), S("O", "B"), S("C", "D")], circles=[{"center": "O", "through": "A"}])
MANY_ARCS["arcs"] = [{"center": "O", "start": "_A", "end": "_C", "hidden": True},
                     {"center": "O", "start": "_B", "end": "_D", "hidden": True}]
POINTS_ON_AXES = {"type": "graph", "units": True, "circles": [], "marks": [],
                  "points": [P("O", "0", "0"), P("A", "2", "1"), P("B", "-4", "0"), P("C", "-2", "4"),
                             P("E", "0", "-3"), H("_Cx", "-2", "0"), H("_Cy", "0", "4"), L("+", "0", "5")],
                  "segments": [S("A", "B"), S("B", "C"), S("C", "A"), S("C", "_Cx", True), S("C", "_Cy", True)],
                  "functions": [{"expr": "2*x + 8", "x_from": "-5", "x_to": "-1", "label": "G_f"}]}
PLANES = {"type": "solid", "circles": [], "functions": [], "marks": [],
          "points": [H("_1", "2", "2"), H("_2", "12", "2"), H("_3", "5", "5", "3"), H("_4", "15", "5", "3"),
                     H("_5", "3.5", "3.5", "1.5"), H("_6", "13.5", "3.5", "1.5"), L("a", "8.5", "3.5", "1.5"),
                     L("c", "7", "2"), L("\\alpha", "3", "2.2", "0.2")],
          "segments": [S("_1", "_2"), S("_1", "_3"), S("_3", "_4"), S("_4", "_2"), S("_5", "_6")]}


@pytest.mark.parametrize("figure", [RIGHT_TRIANGLE, TWO_TRIANGLES, MANY_ARCS, POINTS_ON_AXES, PLANES],
                         ids=["upright side and narrow angle", "two small triangles", "arcs around a circle",
                              "points on numbered axes", "names on their own lines"])
def test_no_text_lies_on_a_line_or_on_another_text(drawn, figure):
    assert unreadable(drawn(figure)) == []


def test_where_no_place_is_free_a_text_covers_a_piece_of_a_line_never_a_dot_or_another_text(drawn):
    # The sets of numbers as rings: the names of the numbers are wider than the ring they are in.
    ring = plane([H("_O", "0", "0"), H("_r", "2", "0"), H("_R", "3", "0"), P("-8", "-2.2", "0"), P("-23", "0", "-2.2"),
                  P("-0,8(4)", "1.8", "1.8"), P("-\\sqrt{23}", "-1.8", "-1.8"), P("-\\frac{12}{31}", "1.8", "-1.8"),
                  P("7", "-0.5", "0.2"), P("14", "0.8", "0.2"), P("0", "0.2", "-0.5")], [],
                 circles=[{"center": "_O", "through": "_r"}, {"center": "_O", "through": "_R"}])

    ax = drawn(ring)

    texts, dots = list(ax.texts), [line for line in ax.lines if line.get_marker() == "o"]
    assert any(t.get_bbox_patch() for t in texts)  # or this figure is not crowded enough to test anything
    everything = ink(ax, *ax.lines, *ax.patches, *texts)
    assert not any((ink(ax, part) & ~everything).any() for part in dots + texts)
    assert sum(ink(ax, t).astype(int) for t in texts).max() == 1


def test_a_name_stands_nearer_to_its_own_point_than_to_any_other(drawn):
    # P is the foot of the perpendicular from O on the line, right next to A, and the numbers stand under the axis.
    graph = {"type": "graph", "units": True, "circles": [], "functions": [{"expr": "3*x+6", "x_from": "-5/2", "x_to": "1/2", "label": ""}],
             "points": [P("A", "-2", "0"), P("B", "0", "6"), P("P", "-9/5", "3/5"), P("O", "0", "0"), L("-2", "-1.6", "-0.6")],
             "segments": [S("O", "P")], "marks": [{"kind": "right_angle", "points": ["O", "P", "B"], "text": ""}]}

    ax = drawn(graph)

    dots = {"$A$": (-2, 0), "$B$": (0, 6), "$P$": (-1.8, 0.6), "$O$": (0, 0)}
    for t in ax.texts:
        if t.get_text() in dots:
            assert min(dots, key=lambda name: np.hypot(*np.subtract(dots[name], t.get_position()))) == t.get_text()


def test_numbers_that_belong_together_have_one_size(drawn):
    ax = drawn(plane([H("_O", "0", "0"), H("_r", "1", "0"), H("_R", "4", "0"), L("0", "-0.6", "-0.2"), L("1", "-0.2", "-0.2"),
                      L("2", "0.2", "-0.2"), L("25", "0.6", "-0.2")], [],
                     circles=[{"center": "_O", "through": "_r"}, {"center": "_O", "through": "_R"}]))

    assert len({t.get_fontsize() for t in ax.texts}) == 1
    assert unreadable(ax) == []


def test_the_value_of_an_angle_fits_between_its_arc_and_the_side_across(drawn):
    small = plane([P("A", "-9", "3*sqrt(3)"), P("B", "-6", "0"), P("C", "0", "0"), P("D", "6", "6*sqrt(3)"), P("E", "12", "0")],
                  [S("A", "B"), S("B", "E"), S("C", "A"), S("C", "D"), S("D", "E"), S("A", "D")],
                  [angle("C", "B", "A", "120^\\circ")])

    ax = drawn(small)

    value = next(t for t in ax.texts if "120" in t.get_text())
    assert Path([(-9, 3 * 3 ** 0.5), (-6, 0), (0, 0)]).contains_point(value.get_position())
    assert unreadable(ax) == []


def arcs(ax, x, y) -> list[float]:
    """The radii of the arcs drawn around a point."""
    return sorted(a.width / 2 for a in ax.patches if isinstance(a, Arc) and np.allclose(a.center, (x, y)))


def congruent(value) -> dict:
    """Two congruent triangles, A = D and B = E marked, with this value written on B and E."""
    return plane([P("A", "1", "2"), P("B", "0", "0"), P("C", "3", "0"), P("D", "6", "2"), P("E", "5", "0"), P("F", "8", "0")],
                 [S("A", "B"), S("B", "C"), S("C", "A"), S("D", "E"), S("E", "F"), S("F", "D")],
                 [angle("B", "A", "C", ""), angle("E", "D", "F", ""), angle("C", "B", "A", value), angle("F", "E", "D", value)])


def test_only_equal_angles_have_the_same_number_of_arcs(drawn):
    ax = drawn(congruent(""))

    # One arc on each of the four would also say that A = B.
    assert [len(arcs(ax, *vertex)) for vertex in ((1, 2), (6, 2), (0, 0), (5, 0))] == [1, 1, 2, 2]


def test_an_angle_with_no_equal_or_with_its_value_written_has_one_arc(drawn):
    adjacent = drawn(plane([P("O", "0", "0"), P("A", "4", "4"), P("B", "6", "0"), P("C", "6", "-1")],
                           [S("O", "A"), S("O", "B"), S("O", "C")],
                           [angle("A", "O", "B", ""), angle("B", "O", "C", "")]))
    measured = drawn(congruent("63^\\circ"))

    assert len(arcs(adjacent, 0, 0)) == 2
    assert [len(arcs(measured, *vertex)) for vertex in ((1, 2), (6, 2), (0, 0), (5, 0))] == [1, 1, 1, 1]


def test_the_arcs_of_two_halves_do_not_run_into_each_other(drawn):
    # The three bisectors of a triangle: one, two and three arcs on each half of A, B and C.
    ax = drawn(plane([P("A", "5", "12"), P("B", "0", "0"), P("C", "14", "0"), P("I", "6", "4")],
                     [S("A", "B"), S("B", "C"), S("C", "A"), S("A", "I"), S("B", "I"), S("C", "I")],
                     [angle("B", "A", "I", ""), angle("I", "A", "C", ""), angle("C", "B", "I", ""), angle("I", "B", "A", ""),
                      angle("A", "C", "I", ""), angle("I", "C", "B", "")]))

    radii = [arcs(ax, *vertex) for vertex in ((5, 12), (0, 0), (14, 0))]
    assert [len(r) for r in radii] == [2, 4, 6]
    assert all(np.diff(r).min() > 0.01 * 14 for r in radii)


def test_the_name_of_a_plane_stays_inside_it(drawn):
    corners = [(0, 0), (8, 0), (11, 1), (3, 1)]
    thin = plane([H(f"_{i}", str(x), str(y)) for i, (x, y) in enumerate(corners)] + [L("\\alpha", "0.7", "0.2")],
                 [S("_0", "_1"), S("_1", "_2"), S("_2", "_3"), S("_3", "_0")])

    ax = drawn(thin)

    assert Path(corners).contains_point(ax.texts[0].get_position())
    assert unreadable(ax) == []


def test_a_label_moves_straight_away_from_the_lines_under_it(drawn):
    # The number of a coordinate, given exactly on the axis, and the one of a unit mark, given a little too close to it.
    ax = drawn(plane([H("_o", "0", "0"), H("_x", "6", "0"), H("_y", "0", "6"), P("M", "4", "5"), H("_Mx", "4", "0"),
                      H("_My", "0", "5"), L("4", "4", "0"), L("5", "0", "5"), H("_t", "-0.1", "2"), H("_u", "0.1", "2"),
                      L("2", "0.2", "2")],
                     [S("_o", "_x"), S("_o", "_y"), S("M", "_Mx", True), S("M", "_My", True), S("_t", "_u")]))

    place = {t.get_text(): t.get_position() for t in ax.texts}
    assert place["$4$"][0] == pytest.approx(4) and place["$4$"][1] < 0
    assert place["$5$"][1] == pytest.approx(5) and place["$5$"][0] < 0
    assert place["$2$"][1] == pytest.approx(2) and place["$2$"][0] < 0.3
    assert unreadable(ax) == []


def test_a_number_line_has_its_labels_above_and_its_infinities_at_the_ends(drawn):
    line = {"type": "numberline", "segments": [], "circles": [], "functions": [], "marks": [],
            "points": [P("0", "0", "0"), P("2", "2", "0"), L("O", "0", "0.5"), L("-\\infty", "-oo", "0"),
                       L("+\\infty", "oo", "0")],
            "intervals": [{"from": "2", "to": "oo", "from_closed": True, "to_closed": False}]}

    ax = drawn(line)

    place = {t.get_text(): t.get_position() for t in ax.texts}
    assert place["$0$"][1] < 0 < place["$O$"][1]
    assert place["$-\\infty$"][0] < 0 and place["$+\\infty$"][0] > 2
    dashed = [line.get_xdata()[0] for line in ax.lines if line.get_linestyle() == "--"]
    assert dashed == [2]  # an interval that goes on has no end to mark
    assert unreadable(ax) == []
    axis, zero, letter = (np.flatnonzero(ink(ax, *(t for t in ax.texts if t.get_text() == text)).any(axis=1))
                          for text in ("", "$0$", "$O$"))
    assert abs((axis.mean() - letter.max()) - (zero.min() - axis.mean())) < 3  # as close above the line as below it
