"""Reading a short math string with SymPy without letting it run code or run away.

SymPy's parser evaluates the string as Python, so only numbers, operators and the names a caller lists may reach it. And
it computes what it parses: "9^9^9" is a number with hundreds of millions of digits and never finishes (health audit
2026-11-19 M1). So a string is read unevaluated first, its powers are checked, and only a tame one is read again for
real. The answer check, the figure check and the lesson check all read through `parse`.
"""

import re
from collections.abc import Callable, Iterable

import sympy

MAX_EXPONENT = 100

_SAFE = re.compile(r"^[0-9A-Za-z_+\-*/^().,\s]+$")
_NAME = re.compile(r"[A-Za-z_]\w*")
_NUMBERS = {"Integer": sympy.Integer, "Float": sympy.Float, "Rational": sympy.Rational,
            "Symbol": sympy.Symbol}  # what parse_expr's number handling calls


def parse(text, functions: Iterable[str], is_variable: Callable[[str], object] = lambda name: False,
          max_length: int | None = None):
    """The SymPy value of a short string ("^" is a power), or None when it is not one that may be read: a character
    outside plain math, a name that is neither in `functions` (SymPy's own names) nor a variable, more than `max_length`
    characters, a power that could take forever, or anything SymPy cannot parse."""
    text = "" if text is None else str(text).replace("^", "**").strip()
    if not text or (max_length and len(text) > max_length) or not _SAFE.match(text) or "__" in text:
        return None
    local = {name: getattr(sympy, name) for name in functions}
    for name in _NAME.findall(text):
        if name not in local:
            if not is_variable(name):
                return None
            local[name] = sympy.Symbol(name)
    try:
        return parse_tame(text, local, dict(_NUMBERS))
    except Exception:  # noqa: BLE001 - any parse problem means "not a value"
        return None


def tame(expression) -> bool:
    """No power that could take forever: an exponent is a plain number up to MAX_EXPONENT (or a fraction of one), never
    itself a power ("9**9**9"). Read unevaluated, a division is a power with exponent -1 ("1/2" = 1 * 2**-1): that one
    is allowed inside an exponent, so "4**(1/2)" reads; any other power there is refused."""
    for power in expression.atoms(sympy.Pow):
        exponent = power.exp
        if not exponent.is_number or any(inner.exp != -1 for inner in exponent.atoms(sympy.Pow)):
            return False
        value = exponent.doit()  # sums and products of plain numbers ("-3", "3 - 1"): cheap to compute
        if not value.is_Rational or abs(value) > MAX_EXPONENT:
            return False
    return True


def parse_tame(text: str, local_dict: dict, global_dict: dict):
    """The evaluated SymPy value of `text`, or None when one of its powers is not tame. Parse errors propagate."""
    scope = {**global_dict, "Add": sympy.Add, "Mul": sympy.Mul, "Pow": sympy.Pow}  # what evaluate=False calls
    raw = sympy.parse_expr(text, local_dict=local_dict, global_dict=scope, evaluate=False)
    if not tame(raw):
        return None
    return sympy.parse_expr(text, local_dict=local_dict, global_dict=global_dict)
