"""The backend writes the hints and the lessons and rewrites a follow-up with the same prompts as the command line and the measurements
here (tutor.cli, tutor.evaluate_help), kept as its resources. Whoever changes a prompt on one side changes it on the other."""

import json
from pathlib import Path

import pytest

from tutor import synthesize, verify_lesson
from tutor.conversation import CONDENSE_PROMPT
from tutor.help_chain import PROMPT

RESOURCES = Path(__file__).parents[2] / "backend" / "src" / "main" / "resources" / "tutor"


@pytest.mark.parametrize(("name", "prompt"), [("hint", PROMPT), ("follow-up", CONDENSE_PROMPT)])
def test_the_backend_sends_the_same_prompt(name, prompt):
    for part, message in zip(("system", "human"), prompt.messages, strict=True):
        assert (RESOURCES / f"{name}-{part}.txt").read_text(encoding="utf-8") == message.prompt.template


LESSONS = RESOURCES.parent / "lessonflow"


@pytest.mark.parametrize(("name", "prompt"), [("write", synthesize.SYSTEM), ("correct", synthesize.REVISE),
                                              ("review", verify_lesson.REVIEW_SYSTEM)])
def test_the_backend_writes_the_lessons_with_the_same_rules(name, prompt):
    assert (LESSONS / f"{name}.txt").read_text(encoding="utf-8") == prompt


@pytest.mark.parametrize(("name", "value"), [("lesson-schema", synthesize.SCHEMA),
                                             ("review-schema", verify_lesson.REVIEW_SCHEMA),
                                             ("teacher-decisions", list(synthesize.TEACHER_DECISIONS))])
def test_the_backend_asks_for_the_same_shape(name, value):
    assert json.loads((LESSONS / f"{name}.json").read_text(encoding="utf-8")) == value
