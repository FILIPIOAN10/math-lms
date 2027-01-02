"""The backend writes the hints and "De ce am greșit?" itself (ro.mathlms.tutor) with the same prompts, kept as its
resources. Whoever changes a prompt on one side changes it on the other."""

from pathlib import Path

import pytest

from tutor.help_chain import PROMPT
from tutor.mistake import MISTAKE_PROMPT, RULES_PROMPT

RESOURCES = Path(__file__).parents[2] / "backend" / "src" / "main" / "resources" / "tutor"


@pytest.mark.parametrize(("name", "prompt"), [("hint", PROMPT), ("mistake", MISTAKE_PROMPT), ("rules", RULES_PROMPT)])
def test_the_backend_sends_the_same_prompt(name, prompt):
    for part, message in zip(("system", "human"), prompt.messages, strict=True):
        assert (RESOURCES / f"{name}-{part}.txt").read_text(encoding="utf-8") == message.prompt.template
