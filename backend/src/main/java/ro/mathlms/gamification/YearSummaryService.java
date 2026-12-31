package ro.mathlms.gamification;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.Chapter;
import ro.mathlms.content.ChapterRepository;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.mastery.MasteryCalculator;
import ro.mathlms.mastery.MasteryCalculator.Answer;
import ro.mathlms.mastery.MasteryCalculator.Tally;
import ro.mathlms.mastery.MasteryService;
import ro.mathlms.user.User;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Month;
import java.time.ZoneId;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * „Anul tău în cifre": what a student did since 1 September, worked out when asked and kept nowhere. Only good news: a
 * chapter is named when it went well or got better, never when it did not.
 */
@Service
public class YearSummaryService {

    private static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    /** Fewer questions than this do not make a "best chapter". */
    static final int MIN_QUESTIONS = 5;
    static final int BEST_FROM = 50;
    /** A chapter grew when the later answers beat the earlier ones by this much, with enough answers on each side. */
    static final int MIN_GROWTH = 10;
    static final int MIN_EACH_SIDE = 3;

    public record BestChapterDto(String title, int percent) {
    }

    public record GrownChapterDto(String title, int from, int to) {
    }

    /** {@code startYear} 2026 = the school year 2026–2027. {@code best} and {@code grown} null = nothing to name yet. */
    public record YearSummaryDto(String studentName, int startYear, int questions, int minutes, int tests, int badges,
                                 int mistakesLearned, BestChapterDto best, GrownChapterDto grown) {
    }

    record Best(Long chapterId, int percent, int questions) {
    }

    record Grown(Long chapterId, int from, int to) {
        int by() {
            return to - from;
        }
    }

    private final NamedParameterJdbcTemplate jdbc;
    private final ActivityCounter activity;
    private final BadgeService badges;
    private final MasteryService mastery;
    private final EnMasteryService enMastery;
    private final ChapterRepository chapters;
    private final EnChapterRepository enChapters;
    private final Clock clock;

    public YearSummaryService(NamedParameterJdbcTemplate jdbc, ActivityCounter activity, BadgeService badges,
                              MasteryService mastery, EnMasteryService enMastery, ChapterRepository chapters,
                              EnChapterRepository enChapters, Clock clock) {
        this.jdbc = jdbc;
        this.activity = activity;
        this.badges = badges;
        this.mastery = mastery;
        this.enMastery = enMastery;
        this.chapters = chapters;
        this.enChapters = enChapters;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public YearSummaryDto of(User student) {
        Instant now = clock.instant();
        int year = schoolYear(LocalDate.ofInstant(now, ZONE));
        Instant from = LocalDate.of(year, Month.SEPTEMBER, 1).atStartOfDay(ZONE).toInstant();
        Long id = student.getId();
        List<Long> one = List.of(id);
        List<Answer> own = since(from, mastery.answers(id));
        List<Answer> en = since(from, enMastery.answers(id));

        Optional<Best> bestOwn = best(own);
        Optional<Best> bestEn = best(en);
        Optional<Grown> grownOwn = grown(own);
        Optional<Grown> grownEn = grown(en);
        Map<Long, String> titles = chapters.findByIdsFetched(ids(bestOwn.map(Best::chapterId), grownOwn.map(Grown::chapterId)))
                .stream().collect(Collectors.toMap(Chapter::getId, Chapter::getTitle));
        Map<Long, String> enTitles = enChapters.findAllById(ids(bestEn.map(Best::chapterId), grownEn.map(Grown::chapterId)))
                .stream().collect(Collectors.toMap(EnChapter::getId, EnChapter::getTitle));
        // The class's own chapters and the EN ones are two lists of ids: named first, then the better of the two.
        BestChapterDto best = Stream.concat(
                        bestOwn.stream().map(b -> new BestChapterDto(titles.get(b.chapterId()), b.percent())),
                        bestEn.stream().map(b -> new BestChapterDto(enTitles.get(b.chapterId()), b.percent())))
                .max(Comparator.comparingInt(BestChapterDto::percent)).orElse(null);
        GrownChapterDto grown = Stream.concat(
                        grownOwn.stream().map(g -> new GrownChapterDto(titles.get(g.chapterId()), g.from(), g.to())),
                        grownEn.stream().map(g -> new GrownChapterDto(enTitles.get(g.chapterId()), g.from(), g.to())))
                .max(Comparator.comparingInt(g -> g.to() - g.from())).orElse(null);

        MapSqlParameterSource params = new MapSqlParameterSource("student", id).addValue("from", Timestamp.from(from));
        return new YearSummaryDto(student.getFullName(), year,
                activity.questions(one, from, now).getOrDefault(id, 0),
                activity.minutes(one, from, now).getOrDefault(id, 0),
                count("SELECT count(*) FROM quiz_attempts WHERE student_id = :student AND mode = 'TEST' AND submitted_at >= :from", params),
                (int) badges.badges(id).stream().filter(b -> !b.earnedAt().isBefore(from)).count(),
                count("SELECT count(*) FROM mistake_entries WHERE student_id = :student AND learned_at >= :from", params),
                best, grown);
    }

    /** The school year starts on 1 September: in January 2027 it is still 2026. */
    static int schoolYear(LocalDate day) {
        return day.getMonthValue() >= Month.SEPTEMBER.getValue() ? day.getYear() : day.getYear() - 1;
    }

    /** The chapter with the highest level this year, the one with more questions behind it when two are level. */
    static Optional<Best> best(Collection<Answer> answers) {
        return MasteryCalculator.latestPerQuestion(answers).values().stream()
                .flatMap(byChapter -> byChapter.entrySet().stream())
                .filter(e -> e.getValue().questions() >= MIN_QUESTIONS && e.getValue().percent() != null
                        && e.getValue().percent() >= BEST_FROM)
                .map(e -> new Best(e.getKey(), e.getValue().percent(), e.getValue().questions()))
                .max(Comparator.comparingInt(Best::percent).thenComparingInt(Best::questions));
    }

    /** The chapter whose later answers are the furthest above its earlier ones. */
    static Optional<Grown> grown(Collection<Answer> answers) {
        return answers.stream().filter(a -> a.chapterId() != null && a.earned() != null)
                .collect(Collectors.groupingBy(Answer::chapterId)).entrySet().stream()
                .flatMap(e -> growth(e.getKey(), e.getValue()).stream())
                .filter(g -> g.by() >= MIN_GROWTH)
                .max(Comparator.comparingInt(Grown::by));
    }

    /** Cut near the middle, but only between two moments: the answers of one test were all handed in together. */
    private static Optional<Grown> growth(Long chapterId, List<Answer> answers) {
        List<Answer> inTime = answers.stream().sorted(Comparator.comparing(Answer::at)).toList();
        int n = inTime.size();
        Integer cut = null;
        for (int i = MIN_EACH_SIDE; i <= n - MIN_EACH_SIDE; i++) {
            if (inTime.get(i).at().isAfter(inTime.get(i - 1).at())
                    && (cut == null || Math.abs(2 * i - n) < Math.abs(2 * cut - n))) {
                cut = i;
            }
        }
        if (cut == null) {
            return Optional.empty();
        }
        Integer before = percent(inTime.subList(0, cut));
        Integer after = percent(inTime.subList(cut, n));
        return before == null || after == null ? Optional.empty() : Optional.of(new Grown(chapterId, before, after));
    }

    private static Integer percent(List<Answer> answers) {
        return new Tally(answers.stream().mapToInt(Answer::earned).sum(),
                answers.stream().mapToInt(Answer::points).sum(), answers.size()).percent();
    }

    private static List<Answer> since(Instant from, List<Answer> answers) {
        return answers.stream().filter(a -> !a.at().isBefore(from)).toList();
    }

    private static Set<Long> ids(Optional<Long> a, Optional<Long> b) {
        return Stream.of(a, b).flatMap(Optional::stream).collect(Collectors.toCollection(HashSet::new));
    }

    private int count(String sql, MapSqlParameterSource params) {
        Integer n = jdbc.queryForObject(sql, params, Integer.class);
        return n == null ? 0 : n;
    }
}
