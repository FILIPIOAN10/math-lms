"""What the help chain finds and decides on a golden set with the distance gate open: one JSON line per question, without
any text of the book. From one run any `max_distance` can be judged, and another search (the Java one) compared with it.

    uv run python -X utf8 scripts/measure_gate.py eval/golden-en.jsonl eval/gemini-baseline.jsonl

Paid (one embedding and one short answer per question). Lines already in the output file are kept, so a run cut short by
the network goes on where it stopped; delete the file to measure again.
"""

import json
import pathlib
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed

from tutor.chunking import content_hash
from tutor.config import get_settings
from tutor.console import utf8
from tutor.evaluate import Question, load_golden
from tutor.help_chain import HelpService

OPEN = 2.0  # the largest cosine distance there is


def measure(service: HelpService, q: Question) -> dict:
    result = service.run(q.question, slot=q.slot, levels=1)
    return {"id": q.id, "kind": q.kind, "gold": q.gold, "slot": q.slot, "strategy": result.strategy,
            "best": result.best_distance, "answered": result.answered,
            "reason": result.refusal.reason if result.refusal else None,
            "codes": [p.code for p in result.passages], "chunks": [content_hash(p.content) for p in result.passages]}


def main() -> int:
    utf8(sys.stdout)
    questions, path = load_golden(pathlib.Path(sys.argv[1])), pathlib.Path(sys.argv[2])
    done = {json.loads(line)["id"] for line in path.read_text(encoding="utf-8").splitlines()} if path.exists() else set()
    service = HelpService.from_settings(get_settings().model_copy(update={"max_distance": OPEN}))
    failed = 0
    with ThreadPoolExecutor(12) as pool, path.open("a", encoding="utf-8", newline="\n") as out:
        jobs = {pool.submit(measure, service, q): q for q in questions if q.id not in done}
        for job in as_completed(jobs):
            try:
                out.write(json.dumps(job.result(), ensure_ascii=False) + "\n")
                out.flush()
            except Exception as error:  # noqa: BLE001 - one question the network lost must not lose the others
                failed += 1
                print(f"{jobs[job].id}: {type(error).__name__}")
    print(f"Măsurate: {len(questions) - failed} din {len(questions)}" + (" (rulează din nou)" if failed else ""))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
