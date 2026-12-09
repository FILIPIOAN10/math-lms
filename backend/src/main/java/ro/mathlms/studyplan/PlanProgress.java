package ro.mathlms.studyplan;

import ro.mathlms.studyplan.StudyPlanGenerator.Item;
import ro.mathlms.studyplan.StudyPlanGenerator.ItemType;
import ro.mathlms.studyplan.StudyPlanGenerator.Week;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Which steps of a plan the student has done lately, so the plan shows them ticked and points at the next one. A
 * chapter's steps are a chain - lesson, practice, mini test - and a step counts as done when it, or a later step of the
 * same chapter, was done: whoever passed the mini test is past the practice, whoever practised without reading the
 * lesson again does not need it now. The review and a mock paper are never ticked (the review has its own count, a mock
 * paper is worth doing again). Pure: the steps come from {@link EnGoalService#doneSteps}, which keeps "lately" to
 * {@value EnGoalService#STEP_DAYS} days, so a chapter that stays in the plan comes round again.
 */
final class PlanProgress {

    private static final List<ItemType> CHAIN = List.of(ItemType.LESSON, ItemType.PRACTICE, ItemType.MINI_TEST);

    private PlanProgress() {
    }

    /** The same weeks, each item marked done or not from {@code done} (chapter id → the steps done there). */
    static List<Week> withDone(List<Week> weeks, Map<Long, Set<ItemType>> done) {
        return weeks.stream()
                .map(w -> new Week(w.number(), w.start(), w.end(), w.finalWeek(),
                        w.items().stream().map(i -> i.withDone(isDone(i, done))).toList()))
                .toList();
    }

    private static boolean isDone(Item item, Map<Long, Set<ItemType>> done) {
        int at = CHAIN.indexOf(item.type());
        if (item.chapterId() == null || at < 0) {
            return false;
        }
        Set<ItemType> inChapter = done.getOrDefault(item.chapterId(), Set.of());
        return CHAIN.subList(at, CHAIN.size()).stream().anyMatch(inChapter::contains);
    }
}
