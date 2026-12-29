"""The shared rule for reading math strings: no power that could take forever, and - in the three readers built on it
- nothing but numbers, operators and listed names ever reaches SymPy's parser (which evaluates what it reads)."""

import time

import pytest
import sympy

from tutor import answer_check, figures, verify_lesson
from tutor.safe_math import MAX_EXPONENT, parse, parse_tame, tame


def scope() -> dict:
    out: dict = {}
    exec("from sympy import Integer, Float, Rational, Symbol", out)
    return out


def read(text: str):
    return parse_tame(text, {}, scope())


# --- tame / parse_tame ---


@pytest.mark.parametrize("text, value", [
    ("2 + 3 * 4", 14),
    ("2**10", 1024),
    ("2**(-3)", sympy.Rational(1, 8)),
    (f"2**{MAX_EXPONENT}", 2 ** MAX_EXPONENT),
    ("2**(3 - 1)", 4),
])
def test_a_tame_expression_is_read_and_computed(text, value):
    assert read(text) == value


@pytest.mark.parametrize("text", [
    "9**9**9",  # a power tower: hundreds of millions of digits
    "2**(2**3)",  # an exponent that is itself a power
    f"2**{MAX_EXPONENT + 1}",  # a plain exponent above the limit
    f"10**(-{MAX_EXPONENT + 1})",  # the limit holds both ways
    "2**0.5",  # not a rational exponent
])
def test_an_untamed_power_is_refused_before_it_is_computed(text):
    started = time.monotonic()
    assert read(text) is None
    assert time.monotonic() - started < 2  # refused, not computed


@pytest.mark.parametrize("text, value", [
    ("4**(1/2)", 2),
    ("8**(2/3)", 4),
    ("9**(-1/2)", sympy.Rational(1, 3)),
    ("2**(1/2)", sympy.sqrt(2)),
])
def test_a_fraction_written_as_a_division_is_a_tame_exponent(text, value):
    assert read(text) == value


@pytest.mark.parametrize("text", [
    "2**(1/(9**9**9))",  # a power hidden in the denominator
    "2**(1/(2**3))",  # any power other than the division itself
    "2**(1/0)",  # not a number
    f"2**({MAX_EXPONENT + 1}/1)",  # the limit holds for a written fraction too
])
def test_a_division_in_an_exponent_lets_nothing_else_through(text):
    started = time.monotonic()
    assert read(text) is None
    assert time.monotonic() - started < 2


def test_a_symbolic_exponent_is_refused():
    x = sympy.Symbol("x")
    assert tame(sympy.Pow(2, x, evaluate=False)) is False
    assert parse_tame("2**x", {"x": x}, scope()) is None


def test_an_expression_without_powers_is_tame():
    assert tame(sympy.parse_expr("1 + 2*3", evaluate=False)) is True


def test_a_parse_error_propagates_to_the_caller():
    with pytest.raises(SyntaxError):
        read("2 +* 3")


# --- parse: the one way in ---


def test_only_the_names_a_caller_lists_are_read():
    assert parse("sqrt(4)", ["sqrt"]) == 2
    assert parse("sqrt(4)", ["Abs"]) is None
    assert parse("x + 1", ["sqrt"]) is None
    assert parse("x + 1", ["sqrt"], lambda name: name == "x") == sympy.Symbol("x") + 1


def test_a_variable_may_be_named_like_a_sympy_constant():
    # in an exercise E and I are points or unknowns, not Euler's number and the imaginary unit
    assert parse("E + I", [], str.isalpha) == sympy.Symbol("E") + sympy.Symbol("I")


def test_a_string_over_the_limit_is_not_read():
    assert parse("1 + 1", [], max_length=5) == 2
    assert parse("1 + 1", [], max_length=4) is None


# --- the readers built on it: what reaches the parser ---

READERS = [
    pytest.param(answer_check.to_expr, id="answer_check.to_expr"),
    pytest.param(figures.parse, id="figures.parse"),
    pytest.param(verify_lesson.parse, id="verify_lesson.parse"),
]


@pytest.mark.parametrize("reader", READERS)
@pytest.mark.parametrize("text", [
    "__import__('os').system('echo pwned')",
    "().__class__.__bases__[0].__subclasses__()",
    "open('/etc/passwd').read()",
    "exec('1')",
    "eval('1')",
    "lambda: 1",
    "Symbol('x').__class__",
    "globals()",
])
def test_code_never_reaches_the_parser(reader, text):
    assert reader(text) is None


@pytest.mark.parametrize("reader", READERS)
def test_a_power_tower_is_refused_by_every_reader(reader):
    started = time.monotonic()
    assert reader("9^9^9") is None
    assert time.monotonic() - started < 2


@pytest.mark.parametrize("reader", READERS)
@pytest.mark.parametrize("text", ["", None])
def test_nothing_is_not_a_value(reader, text):
    assert reader(text) is None


@pytest.mark.parametrize("reader", READERS)
def test_a_plain_answer_is_still_read(reader):
    assert reader("1/2 + 1/4") == sympy.Rational(3, 4)


@pytest.mark.parametrize("reader", READERS)
def test_a_root_written_as_a_fractional_power_is_read(reader):
    assert reader("4^(1/2)") == 2
