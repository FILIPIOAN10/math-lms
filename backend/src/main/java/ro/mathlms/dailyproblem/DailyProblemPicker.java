package ro.mathlms.dailyproblem;

import ro.mathlms.dailyproblem.DailyProblemPool.Candidate;
import ro.mathlms.mastery.EnMasteryService.ChapterToWorkOn;

import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.UnaryOperator;

/** Which of the problems a student may be given comes next. No database here, so the rules are tested on their own. */
final class DailyProblemPicker {

    private DailyProblemPicker() {
    }

    /**
     * The chapters take turns, the weak ones before the others: first the chapter whose last problem is the oldest (none
     * so far = the oldest), on a tie the one that comes first in {@code workOrder}. From it, the first of
     * {@code candidates}. Empty when no chapter the student has met has a problem: one from a lesson the class has not
     * reached would only put them off.
     *
     * @param lastGiven when each chapter last gave a problem
     * @param chapterOf the chapter a page belongs to: a section of a chapter counts as that chapter
     */
    static Optional<Candidate> pick(List<ChapterToWorkOn> workOrder, Map<Long, Instant> lastGiven,
                                    List<Candidate> candidates, UnaryOperator<Long> chapterOf) {
        Map<Long, Candidate> firstOf = new HashMap<>();
        candidates.forEach(c -> firstOf.putIfAbsent(chapterOf.apply(c.chapterId()), c));
        Map<Long, Instant> last = new HashMap<>();
        lastGiven.forEach((page, at) -> last.merge(chapterOf.apply(page), at, (a, b) -> a.isAfter(b) ? a : b));
        Map<Long, Boolean> weak = new LinkedHashMap<>(); // keeps the work order, for the ties
        workOrder.forEach(c -> weak.merge(chapterOf.apply(c.chapterId()), c.weak(), Boolean::logicalOr));
        return weak.keySet().stream()
                .filter(firstOf::containsKey)
                .sorted(Comparator.comparing((Long chapter) -> !weak.get(chapter))
                        .thenComparing(chapter -> last.getOrDefault(chapter, Instant.MIN)))
                .map(firstOf::get)
                .findFirst();
    }
}
