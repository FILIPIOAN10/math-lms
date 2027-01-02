"""Names the browser tests that passed only on the second try (surefire.rerunFailingTestsCount in e2e.yml).

A second try keeps one unlucky click from stopping a release, but it could also hide a real bug that shows up now and
then. So each such test gets a warning on the run's page, with its first error, and the step's output "found" makes
e2e.yml keep the reports and the screenshots, as for a failure.

    python3 .github/scripts/e2e-flaky.py backend/target/surefire-reports
"""

import os
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


def flaky_tests(reports: Path) -> list[tuple[str, str]]:
    found = []
    for report in sorted(reports.glob("TEST-*.xml")):
        for case in ET.parse(report).getroot().iter("testcase"):
            first = next((e for e in case if e.tag in ("flakyFailure", "flakyError")), None)
            if first is not None:
                test = f"{case.get('classname', '').rsplit('.', 1)[-1]}.{case.get('name')}"
                lines = (first.get("message") or first.get("type") or "").strip().splitlines()
                found.append((test, lines[0][:300] if lines else ""))
    return found


def append(variable: str, text: str) -> None:
    if path := os.environ.get(variable):
        with open(path, "a", encoding="utf-8") as file:
            file.write(text)


def main() -> None:
    found = flaky_tests(Path(sys.argv[1]))
    append("GITHUB_OUTPUT", f"found={'true' if found else 'false'}\n")
    if not found:
        print("No test needed a second try.")
        return
    append("GITHUB_STEP_SUMMARY", "### Passed only on the second try\n\n")
    for test, error in found:
        print(f"::warning title=Flaky browser test::{test} passed only on the second try: {error}")
        append("GITHUB_STEP_SUMMARY", f"- `{test}`: {error.replace('<', '&lt;')}\n")


if __name__ == "__main__":
    main()
