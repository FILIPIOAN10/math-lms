"""The backend writes the hints and rewrites a follow-up with the same prompts as the command line and the measurements
here (tutor.cli, tutor.evaluate_help), kept as its resources. Whoever changes a prompt on one side changes it on the other."""

from pathlib import Path

import pytest

from tutor.conversation import CONDENSE_PROMPT
from tutor.help_chain import PROMPT

RESOURCES = Path(__file__).parents[2] / "backend" / "src" / "main" / "resources" / "tutor"


@pytest.mark.parametrize(("name", "prompt"), [("hint", PROMPT), ("follow-up", CONDENSE_PROMPT)])
def test_the_backend_sends_the_same_prompt(name, prompt):
    for part, message in zip(("system", "human"), prompt.messages, strict=True):
        assert (RESOURCES / f"{name}-{part}.txt").read_text(encoding="utf-8") == message.prompt.template
