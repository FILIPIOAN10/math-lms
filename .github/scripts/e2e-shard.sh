#!/usr/bin/env bash
# The browser test classes of one machine out of several, for surefire's -Dtest (e2e.yml):
#   .github/scripts/e2e-shard.sh 1 3   ->   AssignmentsE2eTest,ClassroomE2eTest,...
# Every class lands on exactly one machine. The list is read from the source files, so a new test needs nothing here.
# The slow ones are shared out first, each to the machine with the least work so far. The seconds are only for balance:
# a wrong or missing number makes a run longer, never incomplete.
set -euo pipefail
export LC_ALL=C   # the same order, so the same split, on every machine

shard="${1:?shard number, from 1}"; total="${2:?number of shards}"
if ! [[ "$shard" =~ ^[1-9][0-9]*$ && "$total" =~ ^[1-9][0-9]*$ ]] || [ "$shard" -gt "$total" ]; then
  echo "usage: $0 <shard> <total>, with 1 <= shard <= total" >&2; exit 2
fi
cd "$(dirname "$0")/../../backend/src/test/java"

# Seconds measured on GitHub on 2027-01-01, only for the classes over 30 s; the others count as 11 s.
seconds="
AssignmentsE2eTest 215
PageCrawlE2eTest 158
ClassroomE2eTest 99
StudentTakesTestE2eTest 95
CommunicationE2eTest 57
TeacherStudentParentJourneyE2eTest 49
TrackingE2eTest 43
EnExamE2eTest 39
QuizEditorE2eTest 38
ConsentE2eTest 36
ClassesAndContentE2eTest 33
SmallThingsE2eTest 32
"
# The last machine also runs the weekly digest and the server-down test, each in a step of its own (about 280 s).
alone='^(WeeklyDigestE2eTest|ServerDownE2eTest|E2eBase)$'

{ find . -name '*E2eTest.java'; grep -rlE '@Tag\("e2e"\)|extends E2eBase\b' . --include='*.java'; } \
  | sed -E 's|.*/||; s|\.java$||' | sort -u | grep -vE "$alone" \
  | awk -v seconds="$seconds" '
      BEGIN { n = split(seconds, s); for (i = 1; i < n; i += 2) known[s[i]] = s[i + 1] }
      { print (($1 in known) ? known[$1] : 11), $1 }' \
  | sort -k1,1nr -k2,2 \
  | awk -v shard="$shard" -v total="$total" '
      BEGIN { load[total] = 280 }
      { best = 1
        for (i = 2; i <= total; i++) if (load[i] + 0 < load[best] + 0) best = i
        load[best] += $1
        if (best == shard) list = list (list == "" ? "" : ",") $2 }
      END { if (list == "") exit 1; print list }'
