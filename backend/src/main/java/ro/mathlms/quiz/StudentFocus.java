package ro.mathlms.quiz;

import ro.mathlms.quiz.StudentFocusDtos.ClassTopicDto;
import ro.mathlms.quiz.StudentFocusDtos.FocusTopicDto;
import ro.mathlms.quiz.StudentFocusDtos.QuizStudentsDto;
import ro.mathlms.quiz.StudentFocusDtos.StudentRowDto;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * „Pe elevi": per student of one test, what to work on - pure arithmetic over the papers that count, no model is asked.
 * A chapter is to work on below {@value #WEAK_BELOW}% of its points in this test (the bar of „Ce merită exersat"), the
 * chapters where most points were lost first, at most {@value #MAX_TOPICS}. A question with no answer earns 0. A problem
 * with requirements a), b) counts requirement by requirement, each for its own chapter. The class line lists the chapters
 * where most students are under the bar, at most {@value #MAX_CLASS_TOPICS}.
 */
final class StudentFocus {

    static final int WEAK_BELOW = 70;
    static final int MAX_TOPICS = 2;
    static final int MAX_CLASS_TOPICS = 3;

    /** The chapter a question is about; {@code enChapterId} null for a textbook chapter. */
    record Topic(Long enChapterId, String code, String title) {
    }

    /** One question: its on-screen number, its points, its chapter (null = none) and its requirements, if any. */
    record ItemInfo(Long itemId, String number, int points, Topic topic, List<PartInfo> parts) {
        ItemInfo(Long itemId, String number, int points, Topic topic) {
            this(itemId, number, points, topic, List.of());
        }
    }

    /** One requirement: "b", its points and its own chapter (null = none). */
    record PartInfo(Long partId, String label, int points, Topic topic) {
    }

    /** One paper that counts: the points per question id and per requirement id (one with no row was left blank). */
    record Paper(Long studentId, String fullName, Long attemptId, int score, Map<Long, Integer> awarded,
                 Map<Long, Integer> partPoints, Instant parentSeenAt) {
        Paper(Long studentId, String fullName, Long attemptId, int score, Map<Long, Integer> awarded) {
            this(studentId, fullName, attemptId, score, awarded, Map.of(), null);
        }
    }

    private StudentFocus() {
    }

    static QuizStudentsDto build(List<ItemInfo> items, List<Paper> papers) {
        return build(null, items, papers);
    }

    static QuizStudentsDto build(Long quizId, List<ItemInfo> items, List<Paper> papers) {
        int maxScore = items.stream().mapToInt(ItemInfo::points).sum();
        Map<Topic, int[]> classTotals = new LinkedHashMap<>(); // topic -> {earned, possible, weakStudents}
        List<StudentRowDto> rows = new ArrayList<>();
        for (Paper paper : papers) {
            List<String> missed = new ArrayList<>();
            Map<Topic, int[]> mine = new LinkedHashMap<>(); // topic -> {earned, possible}
            for (ItemInfo item : items) {
                if (item.parts().isEmpty()) {
                    int earned = paper.awarded().getOrDefault(item.itemId(), 0);
                    if (earned < item.points()) {
                        missed.add(item.number());
                    }
                    count(mine, item.topic(), earned, item.points());
                    continue;
                }
                List<String> lost = new ArrayList<>(); // the requirements where points were lost
                for (PartInfo part : item.parts()) {
                    int earned = paper.partPoints().getOrDefault(part.partId(), 0);
                    if (earned < part.points()) {
                        lost.add(part.label() + ")");
                    }
                    count(mine, part.topic(), earned, part.points());
                }
                if (!lost.isEmpty()) { // at every requirement = the whole problem
                    missed.add(lost.size() == item.parts().size() ? item.number() : item.number() + " " + listed(lost));
                }
            }
            List<FocusTopicDto> focus = new ArrayList<>();
            mine.forEach((topic, t) -> {
                int[] c = classTotals.computeIfAbsent(topic, k -> new int[3]);
                c[0] += t[0];
                c[1] += t[1];
                if (weak(t[0], t[1])) {
                    c[2]++;
                    focus.add(new FocusTopicDto(topic.enChapterId(), topic.code(), topic.title(), t[0], t[1]));
                }
            });
            focus.sort(Comparator.comparingInt((FocusTopicDto f) -> f.possible() - f.earned()).reversed()
                    .thenComparingDouble(f -> (double) f.earned() / f.possible())
                    .thenComparing(FocusTopicDto::title, Comparator.nullsLast(Comparator.naturalOrder())));
            rows.add(new StudentRowDto(paper.studentId(), paper.fullName(), paper.attemptId(), paper.score(),
                    List.copyOf(missed), focus.stream().limit(MAX_TOPICS).toList(), paper.parentSeenAt()));
        }
        rows.sort(Comparator.comparingInt(StudentRowDto::score)
                .thenComparing(StudentRowDto::fullName, Comparator.nullsLast(Comparator.naturalOrder())));

        List<ClassTopicDto> classFocus = classTotals.entrySet().stream()
                .filter(e -> e.getValue()[2] > 0)
                .map(e -> new ClassTopicDto(e.getKey().enChapterId(), e.getKey().code(), e.getKey().title(),
                        e.getValue()[2], percent(e.getValue()[0], e.getValue()[1])))
                .sorted(Comparator.comparingInt(ClassTopicDto::students).reversed()
                        .thenComparingInt(ClassTopicDto::percent)
                        .thenComparing(ClassTopicDto::title, Comparator.nullsLast(Comparator.naturalOrder())))
                .limit(MAX_CLASS_TOPICS)
                .toList();
        return new QuizStudentsDto(quizId, maxScore, rows, classFocus);
    }

    /** Adds these points to the student's total at the chapter; a question about none (null) counts for none. */
    private static void count(Map<Topic, int[]> totals, Topic topic, int earned, int possible) {
        if (topic != null) {
            int[] t = totals.computeIfAbsent(topic, k -> new int[2]);
            t[0] += earned;
            t[1] += possible;
        }
    }

    /** "b)", "a) și c)", "a), b) și d)". */
    private static String listed(List<String> labels) {
        String last = labels.getLast();
        return labels.size() == 1 ? last : String.join(", ", labels.subList(0, labels.size() - 1)) + " și " + last;
    }

    /** Under the bar; a chapter worth 0 points says nothing. */
    private static boolean weak(int earned, int possible) {
        return possible > 0 && earned * 100 < WEAK_BELOW * possible;
    }

    private static int percent(int earned, int possible) {
        return possible == 0 ? 0 : (int) Math.round(earned * 100.0 / possible);
    }
}
