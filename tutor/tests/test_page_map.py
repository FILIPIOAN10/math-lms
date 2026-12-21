"""Edge cases of the Cuprins map not covered in test_chunking.py: the borders between chapters, the gaps, the
heading parser and the codes built from sections and points."""

import pytest

from tutor import page_map


@pytest.mark.parametrize(
    ("page", "expected"),
    [(8, None), (9, "AI"), (21, "AI"), (22, "AII"), (50, "AVI"), (51, None), (71, None), (72, "AVII"),
     (112, "AX"), (113, "GI"), (220, "GVII"), (221, None), (0, None), (-5, None)],
)
def test_the_first_and_last_page_of_each_range_and_the_gaps(page, expected):
    assert page_map.chapter_for_page(page) == expected


def test_the_ranges_do_not_overlap_and_are_in_order():
    ranges = page_map.CHAPTER_PAGES
    for (first, last, _), (next_first, _, _) in zip(ranges, ranges[1:]):
        assert first <= last < next_first
    codes = [code for _, _, code in ranges]
    assert len(codes) == len(set(codes))


def test_geometry_starts_exactly_at_its_first_page():
    assert page_map.area_of(page_map.GEOMETRY_STARTS - 1) == "A"
    assert page_map.area_of(page_map.GEOMETRY_STARTS) == "G"


@pytest.mark.parametrize(
    ("title", "page", "expected"),
    [("X. ECUAȚII", 94, "AX"), ("  VII. TRIUNGHIUL", 174, "GVII"), ("IX.Ecuații", 88, "AIX"),
     ("XI. CEVA", 10, None),         # beyond the numerals the book uses
     ("IIII. GREȘIT", 10, None),     # not a numeral at all
     ("V 1. Fără punct", 10, None),  # the dot is required
     ("I. 2", 10, None),             # a numeral followed by a number is a list, not a chapter
     ("", 10, None)],
)
def test_chapter_headings(title, page, expected):
    assert page_map.chapter_from_heading(title, page) == expected


@pytest.mark.parametrize(
    ("chapter", "section", "point", "expected"),
    [("AI", None, None, "AI"), ("AI", 5, None, "AIS5"), ("AI", 5, 5, "AIS5P5"),
     ("GIII", 10, 2, "GIIIS10P2"), ("AI", None, 3, "AI")],  # a point without a section is ignored
)
def test_section_codes(chapter, section, point, expected):
    assert page_map.section_code(chapter, section, point) == expected


def test_section_codes_and_parents_round_trip():
    code = page_map.section_code("GVII", 12, 4)
    assert page_map.parents(code) == ["GVIIS12P4", "GVIIS12", "GVII"]


def test_follows_book_ignores_case_and_rejects_unknown_chapters():
    assert page_map.follows_book("aiis5") is True
    assert page_map.follows_book("GVIIS3P1") is True
    assert page_map.follows_book("AXI") is False
    assert page_map.follows_book("A10") is False
