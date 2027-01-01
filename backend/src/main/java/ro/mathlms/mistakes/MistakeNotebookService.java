package ro.mathlms.mistakes;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.enchapter.EnChapterLinkDto;
import ro.mathlms.mistakes.MistakeDtos.ChapterCountDto;
import ro.mathlms.mistakes.MistakeDtos.ChapterGroupDto;
import ro.mathlms.mistakes.MistakeDtos.MistakeDto;
import ro.mathlms.mistakes.MistakeDtos.MistakeOptionDto;
import ro.mathlms.mistakes.MistakeDtos.MistakePartDto;
import ro.mathlms.mistakes.MistakeDtos.NotebookDto;
import ro.mathlms.mistakes.MistakeDtos.RetryAnswerRequest;
import ro.mathlms.mistakes.MistakeDtos.RetryQuestionDto;
import ro.mathlms.mistakes.MistakeDtos.RetryResultDto;
import ro.mathlms.mistakes.MistakeDtos.SelfGrade;
import ro.mathlms.mistakes.MistakeDtos.SummaryDto;
import ro.mathlms.quiz.AnswerKeys;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.NumericAnswer;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Caietul de greșeli (6.1): every question a student got wrong - a grilă or a number answered wrong, a problem without
 * full marks - in a graded test, the daily review or a practice, grouped by EN chapter.
 * <ul>
 *   <li>{@link #recordWrong}: the first wrong answer adds the row; any later one brings it back to "De lucrat"
 *       (streak 0, not learned);</li>
 *   <li>{@link #recordCorrect}: a right answer on a day without one yet adds to the streak; at {@value #LEARNED_AFTER}
 *       the mistake is "Învățat". Two right answers the same day count once. A question never got wrong has no row
 *       and gets none.</li>
 * </ul>
 * A question asked again in a later homework (V124) is one mistake, whichever copy was answered.
 * The key of a question (right option, number, barem) shows only when the student may see the test's key
 * ({@link AnswerKeys}: the grade is in); until then "Reîncearcă" is refused too, since checking an answer gives it away.
 */
@Service
public class MistakeNotebookService {

    public static final int LEARNED_AFTER = 2;
    public static final int MAX_NOTE = 500;
    /** The school's day, like the daily review's. */
    static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");

    private final NamedParameterJdbcTemplate jdbc;
    private final UserRepository userRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizItemPartRepository partRepository;
    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final EnChapterLinks enChapterLinks;
    private final AnswerKeys answerKeys;
    private final Clock clock;

    public MistakeNotebookService(NamedParameterJdbcTemplate jdbc, UserRepository userRepository,
                                  QuizItemRepository itemRepository, QuizOptionRepository optionRepository,
                                  QuizItemPartRepository partRepository, QuizAttemptRepository attemptRepository,
                                  ItemResponseRepository responseRepository, EnChapterLinks enChapterLinks,
                                  QuizRepository quizRepository, Clock clock) {
        this.jdbc = jdbc;
        this.userRepository = userRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.partRepository = partRepository;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.enChapterLinks = enChapterLinks;
        this.answerKeys = new AnswerKeys(quizRepository);
        this.clock = clock;
    }

    /** One right answer's effect: the streak now, whether it is learned, whether this answer made it so. */
    public record Outcome(int correctStreak, boolean learned, boolean learnedNow) {
        static final Outcome NONE = new Outcome(0, false, false);
    }

    private record Row(Long id, Long studentId, Long itemId, String source, Long firstAttemptId, Instant firstWrongAt,
                       Instant lastWrongAt, int correctStreak, LocalDate lastCorrectOn, Instant learnedAt, String note) {
        boolean learned() {
            return learnedAt != null;
        }
    }

    /**
     * The problems whose last try did not go well, before {@code before}, the longest left alone first: what „Problema
     * zilei” may bring back.
     */
    @Transactional(readOnly = true)
    public List<Long> problemsToRedo(Long studentId, Instant before) {
        return jdbc.queryForList("""
                SELECT m.item_id FROM mistake_entries m JOIN quiz_items i ON i.id = m.item_id
                WHERE m.student_id = :student AND m.correct_streak = 0 AND m.learned_at IS NULL
                  AND m.last_wrong_at < :before AND i.type = 'OPEN' AND i.deleted_at IS NULL
                ORDER BY m.last_wrong_at, m.id""",
                new MapSqlParameterSource("student", studentId).addValue("before", Timestamp.from(before)), Long.class);
    }

    // ---------------------------------------------------------------- recording (called inside the caller's transaction)

    /** The question id the student's mistake on this question, or on another copy of it, is kept under; null = none. */
    private static final String THEIR_ITEM = """
            (SELECT m.item_id FROM mistake_entries m JOIN quiz_items i ON i.id = m.item_id
              WHERE m.student_id = :student AND COALESCE(i.repeats_item_id, i.id) =
                    (SELECT COALESCE(q.repeats_item_id, q.id) FROM quiz_items q WHERE q.id = :item)
              ORDER BY m.item_id = :item DESC, m.id LIMIT 1)""";

    /** A wrong answer: adds the mistake, or brings it back to "De lucrat". */
    @Transactional
    public void recordWrong(Long studentId, Long itemId, MistakeSource source, Long attemptId) {
        Timestamp now = Timestamp.from(Instant.now(clock));
        jdbc.update("""
                INSERT INTO mistake_entries (student_id, item_id, source, first_attempt_id, first_wrong_at, last_wrong_at)
                VALUES (:student, COALESCE(%s, :item), :source, :attempt, :now, :now)
                ON CONFLICT (student_id, item_id) DO UPDATE
                    SET last_wrong_at = EXCLUDED.last_wrong_at, correct_streak = 0, last_correct_on = NULL,
                        learned_at = NULL""".formatted(THEIR_ITEM),
                new MapSqlParameterSource().addValue("student", studentId).addValue("item", itemId)
                        .addValue("source", source.name()).addValue("attempt", attemptId).addValue("now", now));
    }

    /** A right answer: counts once per day towards "Învățat"; nothing happens to a question never got wrong. */
    @Transactional
    public Outcome recordCorrect(Long studentId, Long itemId) {
        Instant now = Instant.now(clock);
        LocalDate today = now.atZone(ZONE).toLocalDate();
        MapSqlParameterSource params = new MapSqlParameterSource().addValue("student", studentId).addValue("item", itemId)
                .addValue("today", Date.valueOf(today)).addValue("now", Timestamp.from(now))
                .addValue("after", LEARNED_AFTER);
        List<Outcome> updated = jdbc.query("""
                UPDATE mistake_entries
                SET correct_streak = correct_streak + 1, last_correct_on = CAST(:today AS DATE),
                    learned_at = CASE WHEN correct_streak + 1 >= :after THEN CAST(:now AS TIMESTAMPTZ) ELSE NULL END
                WHERE student_id = :student AND item_id = %s AND learned_at IS NULL
                  AND (last_correct_on IS NULL OR last_correct_on <> CAST(:today AS DATE))
                RETURNING correct_streak, learned_at""".formatted(THEIR_ITEM), params,
                (rs, n) -> new Outcome(rs.getInt("correct_streak"), rs.getTimestamp("learned_at") != null,
                        rs.getTimestamp("learned_at") != null));
        if (!updated.isEmpty()) {
            return updated.get(0);
        }
        List<Outcome> current = jdbc.query("""
                SELECT correct_streak, learned_at FROM mistake_entries WHERE student_id = :student AND item_id = %s"""
                .formatted(THEIR_ITEM), params,
                (rs, n) -> new Outcome(rs.getInt("correct_streak"), rs.getTimestamp("learned_at") != null, false));
        return current.isEmpty() ? Outcome.NONE : current.get(0);
    }

    /** Records every graded answer of one test attempt: wrong or partial ones as mistakes, full marks as right. */
    @Transactional
    public void recordAttempt(QuizAttempt attempt) {
        Long studentId = attempt.getStudent().getId();
        for (ItemResponse response : responseRepository.findByAttemptId(attempt.getId())) {
            QuizItem item = response.getItem();
            Boolean wrong = isWrong(item, response);
            if (wrong == null) {
                continue;
            }
            if (wrong) {
                recordWrong(studentId, item.getId(), MistakeSource.TEST, attempt.getId());
            } else {
                recordCorrect(studentId, item.getId());
            }
        }
    }

    /** Whether a graded answer goes into the notebook; null = not graded (yet) or not answered. */
    static Boolean isWrong(QuizItem item, ItemResponse response) {
        if (item.getType() == QuizItemType.OPEN) {
            Integer awarded = response.getAwardedPoints();
            return awarded == null ? null : awarded < item.getPoints();
        }
        return response.getCorrect() == null ? null : !response.getCorrect();
    }

    // ---------------------------------------------------------------- the student

    @Transactional(readOnly = true)
    public NotebookDto notebook(String studentEmail, String status, String chapterCode) {
        return notebookOf(requireStudent(studentEmail), status, chapterCode, false);
    }

    /** The teacher's view of one student's notebook: the same entries, the key always shown. */
    @Transactional(readOnly = true)
    public NotebookDto notebookForTeacher(Long studentId) {
        User student = userRepository.findById(studentId).filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ContentNotFoundException("Elevul nu există."));
        return notebookOf(student, "all", null, true);
    }

    /** The parent's view: counts per chapter only, from one grouped query instead of the whole notebook. */
    @Transactional(readOnly = true)
    public SummaryDto summary(Long studentId) {
        User student = userRepository.findById(studentId)
                .orElseThrow(() -> new ContentNotFoundException("Elevul nu există."));
        record ItemCounts(Long itemId, int open, int learned) { }
        List<ItemCounts> counts = jdbc.query("""
                SELECT m.item_id, COUNT(*) FILTER (WHERE m.learned_at IS NULL) AS open_count,
                       COUNT(*) FILTER (WHERE m.learned_at IS NOT NULL) AS learned_count
                  FROM mistake_entries m JOIN quiz_items i ON i.id = m.item_id
                 WHERE m.student_id = :student AND i.deleted_at IS NULL
                 GROUP BY m.item_id
                """, new MapSqlParameterSource("student", student.getId()),
                (rs, n) -> new ItemCounts(rs.getLong("item_id"), rs.getInt("open_count"), rs.getInt("learned_count")));
        if (counts.isEmpty()) return new SummaryDto(0, 0, List.of());
        Map<Long, EnChapterLinkDto> links = chapters(itemRepository.findAllById(counts.stream().map(ItemCounts::itemId).toList()));
        Map<String, int[]> totals = new HashMap<>();
        Map<String, EnChapterLinkDto> byCode = new HashMap<>();
        for (ItemCounts c : counts) {
            EnChapterLinkDto chapter = links.get(c.itemId());
            String code = chapter == null ? "" : chapter.code();
            byCode.putIfAbsent(code, chapter);
            int[] total = totals.computeIfAbsent(code, k -> new int[2]);
            total[0] += c.open();
            total[1] += c.learned();
        }
        // same order and "no chapter" wording as notebookOf
        List<ChapterCountDto> chapters = totals.entrySet().stream()
                .sorted(Comparator.comparing((Map.Entry<String, int[]> e) -> e.getKey().isEmpty())
                        .thenComparing(e -> sortKey(e.getKey())))
                .map(e -> {
                    EnChapterLinkDto ch = byCode.get(e.getKey());
                    return new ChapterCountDto(ch == null ? null : ch.code(), ch == null ? "Fără capitol EN" : ch.title(),
                            e.getValue()[0], e.getValue()[1]);
                }).toList();
        return new SummaryDto(chapters.stream().mapToInt(ChapterCountDto::open).sum(),
                chapters.stream().mapToInt(ChapterCountDto::learned).sum(), chapters);
    }

    @Transactional
    public void note(String studentEmail, Long id, String note) {
        User student = requireStudent(studentEmail);
        String text = note == null ? null : note.strip();
        if (text != null && text.length() > MAX_NOTE) {
            throw new MistakeNotebookException("Nota are cel mult " + MAX_NOTE + " de caractere.");
        }
        int updated = jdbc.update("UPDATE mistake_entries SET student_note = :note WHERE id = :id AND student_id = :student",
                new MapSqlParameterSource().addValue("note", text == null || text.isEmpty() ? null : text)
                        .addValue("id", id).addValue("student", student.getId()));
        if (updated == 0) {
            throw new ContentNotFoundException("Greșeala nu există.");
        }
    }

    /** The question again, in practice form; refused while the test's key is hidden. */
    @Transactional(readOnly = true)
    public RetryQuestionDto retry(String studentEmail, Long id) {
        User student = requireStudent(studentEmail);
        Row row = requireOwnRow(student, id);
        QuizItem item = requireRetryable(student, row);
        List<MistakeOptionDto> options = optionRepository.findByItemIdOrderByPosition(item.getId()).stream()
                .map(o -> new MistakeOptionDto(o.getId(), o.getPosition(), o.getText(), null)).toList();
        boolean open = item.getType() == QuizItemType.OPEN;
        List<MistakePartDto> parts = partRepository.findByItemIdOrderByPosition(item.getId()).stream()
                .map(p -> part(p, open)).toList();
        return new RetryQuestionDto(row.id(), item.getId(), item.getType().name(), item.getStatement(),
                item.getImageKey(), options, open ? item.getSolution() : null, parts);
    }

    /** Checks a retry at once and moves the mistake towards "Învățat" (or back to "De lucrat"). */
    @Transactional
    public RetryResultDto answer(String studentEmail, Long id, RetryAnswerRequest request) {
        User student = requireStudent(studentEmail);
        Row row = requireOwnRow(student, id);
        QuizItem item = requireRetryable(student, row);
        if (request == null) {
            throw new MistakeNotebookException("Lipsește răspunsul.");
        }
        Long correctOptionId = null;
        boolean correct;
        switch (item.getType()) {
            case SINGLE_CHOICE -> {
                List<QuizOption> options = optionRepository.findByItemIdOrderByPosition(item.getId());
                QuizOption chosen = options.stream().filter(o -> o.getId().equals(request.optionId())).findFirst()
                        .orElseThrow(() -> new MistakeNotebookException("Varianta nu aparține acestei întrebări."));
                correct = chosen.isCorrect();
                correctOptionId = options.stream().filter(QuizOption::isCorrect).map(QuizOption::getId)
                        .findFirst().orElse(null);
            }
            case NUMERIC -> {
                if (request.numeric() == null || request.numeric().isBlank()) {
                    throw new MistakeNotebookException("Scrie un număr.");
                }
                correct = NumericAnswer.same(item.getNumericAnswer(), request.numeric());
            }
            default -> {
                if (request.selfGrade() == null) {
                    throw new MistakeNotebookException("Spune cum ți-a ieșit, după barem.");
                }
                correct = request.selfGrade() == SelfGrade.CORRECT; // only "corect" counts towards the two
            }
        }
        Outcome outcome;
        if (correct) {
            outcome = recordCorrect(student.getId(), item.getId());
        } else {
            recordWrong(student.getId(), item.getId(), MistakeSource.PRACTICE, null);
            outcome = Outcome.NONE;
        }
        return new RetryResultDto(correct, correctOptionId,
                item.getType() == QuizItemType.NUMERIC ? item.getNumericAnswer() : null, item.getSolution(),
                outcome.learned(), outcome.correctStreak(), item.getVideoId());
    }

    // ---------------------------------------------------------------- building the notebook

    private NotebookDto notebookOf(User student, String status, String chapterCode, boolean showKey) {
        List<Row> rows = rows(student.getId(), status);
        Map<Long, QuizItem> items = itemRepository.findAllById(rows.stream().map(Row::itemId).toList()).stream()
                .filter(i -> i.getDeletedAt() == null)
                .collect(Collectors.toMap(QuizItem::getId, Function.identity()));
        rows = rows.stream().filter(r -> items.containsKey(r.itemId())).toList();
        if (rows.isEmpty()) {
            return new NotebookDto(0, 0, List.of());
        }
        List<QuizAttempt> attempts = attemptRepository.findByStudentIdOrderByStartedAtDesc(student.getId());
        Set<Long> hidden = showKey ? Set.of()
                : answerKeys.hiddenQuizzes(attempts).getOrDefault(student.getId(), Set.of());
        Map<Long, ItemResponse> lastResponse = lastResponses(attempts, items.keySet());
        List<Long> itemIds = List.copyOf(items.keySet());
        Map<Long, List<QuizOption>> options = optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(itemIds).stream()
                .collect(Collectors.groupingBy(o -> o.getItem().getId()));
        Map<Long, List<QuizItemPart>> parts = partRepository.findByItemIdInOrderByItemIdAscPositionAsc(itemIds).stream()
                .collect(Collectors.groupingBy(p -> p.getItem().getId()));
        Map<Long, EnChapterLinkDto> chapters = chapters(items.values());

        Map<String, List<MistakeDto>> groups = new LinkedHashMap<>();
        Map<String, EnChapterLinkDto> groupChapter = new HashMap<>();
        for (Row row : rows) {
            QuizItem item = items.get(row.itemId());
            EnChapterLinkDto chapter = chapters.get(item.getId());
            if (chapterCode != null && !chapterCode.isBlank()
                    && (chapter == null || !chapterCode.equalsIgnoreCase(chapter.code()))) {
                continue;
            }
            String key = chapter == null ? "" : chapter.code();
            groupChapter.putIfAbsent(key, chapter);
            boolean keyHidden = hidden.contains(item.getQuiz().getId());
            groups.computeIfAbsent(key, k -> new ArrayList<>()).add(dto(row, item, keyHidden,
                    options.getOrDefault(item.getId(), List.of()), parts.getOrDefault(item.getId(), List.of()),
                    lastResponse.get(item.getId()), chapter));
        }
        List<ChapterGroupDto> result = new ArrayList<>();
        groups.entrySet().stream()
                .sorted(Comparator.comparing((Map.Entry<String, List<MistakeDto>> e) -> e.getKey().isEmpty())
                        .thenComparing(e -> sortKey(e.getKey())))
                .forEach(e -> {
                    EnChapterLinkDto c = groupChapter.get(e.getKey());
                    int learned = (int) e.getValue().stream().filter(MistakeDto::learned).count();
                    result.add(new ChapterGroupDto(c == null ? null : c.id(), c == null ? null : c.code(),
                            c == null ? "Fără capitol EN" : c.title(), e.getValue().size() - learned, learned,
                            e.getValue()));
                });
        int open = result.stream().mapToInt(ChapterGroupDto::open).sum();
        int learned = result.stream().mapToInt(ChapterGroupDto::learned).sum();
        return new NotebookDto(open, learned, result);
    }

    /** "A3" before "A10", algebra before geometry: the letter, then the number. */
    private static String sortKey(String code) {
        String letters = code.replaceAll("[0-9].*$", "");
        String digits = code.substring(letters.length()).replaceAll("[^0-9]", "");
        return letters + String.format("%04d", digits.isEmpty() ? 0 : Integer.parseInt(digits)) + code;
    }

    private MistakeDto dto(Row row, QuizItem item, boolean keyHidden, List<QuizOption> options, List<QuizItemPart> parts,
                           ItemResponse response, EnChapterLinkDto chapter) {
        QuizOption selected = response == null ? null : response.getSelectedOption();
        String mistakeNote = keyHidden || selected == null || selected.isCorrect() ? null : selected.getMistake();
        return new MistakeDto(row.id(), item.getId(), row.source(), item.getQuiz().getTitle(), item.getType().name(),
                item.getStatement(), item.getImageKey(), item.getPoints(),
                options.stream().map(o -> new MistakeOptionDto(o.getId(), o.getPosition(), o.getText(),
                        keyHidden ? null : o.isCorrect())).toList(),
                selected == null ? null : selected.getId(),
                response == null ? null : response.getNumericAnswer(),
                response == null ? null : response.getAttempt().getId(),
                response == null ? List.of() : response.photoIds(),
                response == null ? null : response.pointsForStudent(),
                keyHidden, keyHidden ? null : item.getSolution(),
                keyHidden || item.getType() != QuizItemType.NUMERIC ? null : item.getNumericAnswer(),
                parts.stream().map(p -> part(p, !keyHidden)).toList(),
                response == null ? null : response.getTeacherComment(), mistakeNote, row.note(), chapter,
                row.learned(), row.correctStreak(), row.firstWrongAt(), row.lastWrongAt(),
                keyHidden ? null : item.getVideoId());
    }

    private static MistakePartDto part(QuizItemPart part, boolean withSolution) {
        return new MistakePartDto(part.getId(), part.label(), part.getStatement(), part.getPoints(),
                withSolution ? part.getSolution() : null);
    }

    /** The EN chapter of each item, resolved with its whole quiz (the numbering needs every question). */
    private Map<Long, EnChapterLinkDto> chapters(java.util.Collection<QuizItem> items) {
        EnChapterLinks.Snapshot snapshot = enChapterLinks.snapshot();
        Map<Long, EnChapterLinkDto> result = new HashMap<>();
        Set<Long> quizIds = items.stream().map(i -> i.getQuiz().getId()).collect(Collectors.toSet());
        Map<Long, List<QuizItem>> byQuiz = itemRepository.findByQuizIdIn(quizIds).stream()
                .collect(Collectors.groupingBy(i -> i.getQuiz().getId()));
        for (List<QuizItem> quizItems : byQuiz.values()) {
            List<QuizItem> ordered = quizItems.stream().sorted(Comparator.comparingInt(QuizItem::getPosition)).toList();
            EnChapterLinks.Resolved resolved = snapshot.resolve(ordered);
            for (QuizItem item : items) {
                if (Objects.equals(item.getQuiz().getId(), ordered.get(0).getQuiz().getId())) {
                    QuizItem same = ordered.stream().filter(i -> i.getId().equals(item.getId())).findFirst().orElse(item);
                    result.put(item.getId(), resolved.linkOf(same));
                }
            }
        }
        return result;
    }

    /** The student's latest handed-in test answer to each of these items. */
    private Map<Long, ItemResponse> lastResponses(List<QuizAttempt> attempts, Set<Long> itemIds) {
        Map<Long, QuizAttempt> handedIn = attempts.stream()
                .filter(a -> a.getMode() != AttemptMode.PRACTICE && a.getStatus() != QuizAttemptStatus.IN_PROGRESS)
                .collect(Collectors.toMap(QuizAttempt::getId, Function.identity()));
        Map<Long, ItemResponse> latest = new HashMap<>();
        if (handedIn.isEmpty()) {
            return latest;
        }
        for (ItemResponse r : responseRepository.findByAttemptIdIn(handedIn.keySet())) {
            Long itemId = r.getItem().getId();
            if (!itemIds.contains(itemId) || (!r.isAnswered() && r.getAwardedPoints() == null)) {
                continue;
            }
            ItemResponse seen = latest.get(itemId);
            if (seen == null || handedIn.get(r.getAttempt().getId()).getStartedAt()
                    .isAfter(handedIn.get(seen.getAttempt().getId()).getStartedAt())) {
                latest.put(itemId, r);
            }
        }
        return latest;
    }

    private List<Row> rows(Long studentId, String status) {
        String filter = switch (status == null ? "open" : status) {
            case "learned" -> " AND learned_at IS NOT NULL";
            case "all" -> "";
            default -> " AND learned_at IS NULL";
        };
        return jdbc.query("SELECT * FROM mistake_entries WHERE student_id = :student" + filter
                        + " ORDER BY last_wrong_at DESC, id DESC",
                new MapSqlParameterSource("student", studentId), (rs, n) -> {
                    Date lastCorrect = rs.getDate("last_correct_on");
                    Timestamp learned = rs.getTimestamp("learned_at");
                    long attempt = rs.getLong("first_attempt_id");
                    Long firstAttempt = rs.wasNull() ? null : attempt;
                    return new Row(rs.getLong("id"), rs.getLong("student_id"), rs.getLong("item_id"),
                            rs.getString("source"), firstAttempt, rs.getTimestamp("first_wrong_at").toInstant(),
                            rs.getTimestamp("last_wrong_at").toInstant(), rs.getInt("correct_streak"),
                            lastCorrect == null ? null : lastCorrect.toLocalDate(),
                            learned == null ? null : learned.toInstant(), rs.getString("student_note"));
                });
    }

    private Row requireOwnRow(User student, Long id) {
        return rows(student.getId(), "all").stream().filter(r -> r.id().equals(id)).findFirst()
                .orElseThrow(() -> new ContentNotFoundException("Greșeala nu există."));
    }

    private QuizItem requireRetryable(User student, Row row) {
        QuizItem item = itemRepository.findById(row.itemId()).filter(i -> i.getDeletedAt() == null)
                .orElseThrow(() -> new ContentNotFoundException("Întrebarea nu mai există."));
        List<QuizAttempt> attempts = attemptRepository.findByStudentIdAndQuizIdIn(student.getId(),
                List.of(item.getQuiz().getId()));
        if (answerKeys.hidden(item.getQuiz(), attempts)) {
            throw new MistakeNotebookException(item.getQuiz().offersCorrections()
                    ? "Rezolvarea apare după ce termini testul, primești nota și îți corectezi greșelile."
                    : "Rezolvarea apare după ce termini testul și primești nota.");
        }
        return item;
    }

    private User requireStudent(String email) {
        return userRepository.findByEmail(email)
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ContentNotFoundException("Nu există un elev cu acest cont."));
    }

    /** One notebook entry as the GDPR export writes it: everything kept about it, the student's own note included. */
    public record ExportEntry(Long id, Long itemId, String source, Long firstAttemptId, Instant firstWrongAt,
                              Instant lastWrongAt, int correctStreak, LocalDate lastCorrectOn, Instant learnedAt,
                              String studentNote) { }

    /** The whole notebook of a student, learned entries too, for the GDPR export. */
    @Transactional(readOnly = true)
    public List<ExportEntry> export(Long studentId) {
        return rows(studentId, "all").stream().map(r -> new ExportEntry(r.id(), r.itemId(), r.source(),
                r.firstAttemptId(), r.firstWrongAt(), r.lastWrongAt(), r.correctStreak(), r.lastCorrectOn(),
                r.learnedAt(), r.note())).toList();
    }

    /** GDPR erasure: the account stays as a tombstone, so the notebook (and the student's notes in it) goes explicitly. */
    @Transactional
    public void eraseStudent(Long studentId) {
        jdbc.update("DELETE FROM mistake_entries WHERE student_id = :s", Map.of("s", studentId));
    }
}
