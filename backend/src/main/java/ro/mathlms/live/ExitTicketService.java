package ro.mathlms.live;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterService;
import ro.mathlms.live.LiveDtos.ExitTicketRequest;
import ro.mathlms.live.LiveDtos.StartRequest;
import ro.mathlms.live.LiveDtos.StartedDto;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.QuizSettings;
import ro.mathlms.teaching.TeacherScope;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * „Bilet de ieșire”: the last minutes of a lesson. Three grile or number questions on the chapter just taught, from the
 * teacher's own tests, none of which the class has had, copied into a test of their own and started live at once. A
 * search and a copy: no model is called.
 */
@Service
public class ExitTicketService {

    static final int QUESTIONS = 3;
    private static final int MAX_TITLE = 200;
    private static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    private final TeacherScope scope;
    private final EnChapterService chapterService;
    private final EnChapterLinks chapterLinks;
    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizAdminService quizAdminService;
    private final LiveSessionService liveSessions;
    private final NamedParameterJdbcTemplate jdbc;
    private final Clock clock;
    private final TransactionTemplate transactions;

    public ExitTicketService(TeacherScope scope, EnChapterService chapterService, EnChapterLinks chapterLinks,
                             QuizRepository quizRepository, QuizItemRepository itemRepository,
                             QuizOptionRepository optionRepository, QuizAdminService quizAdminService,
                             LiveSessionService liveSessions, NamedParameterJdbcTemplate jdbc, Clock clock,
                             PlatformTransactionManager transactionManager) {
        this.scope = scope;
        this.chapterService = chapterService;
        this.chapterLinks = chapterLinks;
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.quizAdminService = quizAdminService;
        this.liveSessions = liveSessions;
        this.jdbc = jdbc;
        this.clock = clock;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    /** A question that may be asked, with the chapter it is on; {@code reserved}: it waits in a draft of this very class. */
    private record Candidate(QuizItem item, EnChapter chapter, boolean reserved) {
    }

    /** The test is written first, in its own transaction: the session draws its code by trying, which cannot be in one. */
    public StartedDto start(ExitTicketRequest request) {
        scope.requireClass(request.classId());
        Long quizId = transactions.execute(status -> write(request.classId(), request.enChapterId()));
        try {
            return liveSessions.start(new StartRequest(quizId, request.classId(), request.timerSeconds()));
        } catch (RuntimeException e) {
            transactions.executeWithoutResult(status -> quizAdminService.deleteQuiz(quizId)); // nobody saw it
            throw e;
        }
    }

    private Long write(Long classId, Long chapterId) {
        List<EnChapter> pages = chapterService.withSections(chapterId);
        List<Candidate> candidates = candidates(classId, pages.stream().map(EnChapter::getId).collect(Collectors.toSet()));
        if (candidates.size() < QUESTIONS) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Pentru un bilet de ieșire sunt necesare " + QUESTIONS
                    + " întrebări grilă sau cu răspuns numeric din acest capitol, pe care clasa nu le-a primit. În testele tale "
                    + switch (candidates.size()) {
                        case 0 -> "nu e niciuna.";
                        case 1 -> "e una singură.";
                        default -> "sunt doar " + candidates.size() + ".";
                    });
        }
        // Not the same three each time; a question kept for this class's next test only when there is nothing else.
        Collections.shuffle(candidates);
        List<Candidate> chosen = candidates.stream().sorted(Comparator.comparing(Candidate::reserved)).limit(QUESTIONS).toList();

        EnChapter chapter = pages.getFirst();
        String day = DAY.format(LocalDate.now(clock.withZone(ZONE)));
        String name = chapter.getCode() + " " + chapter.getTitle();
        int room = MAX_TITLE - "Bilet de ieșire ·  · ".length() - day.length();
        Quiz quiz = quizAdminService.createQuiz(QuizSettings.generated("Bilet de ieșire · "
                + (name.length() > room ? name.substring(0, room - 1) + "…" : name) + " · " + day, null, classId));
        quiz.markExitTicket();
        quizRepository.save(quiz);
        for (int i = 0; i < chosen.size(); i++) {
            QuizItem copy = quizAdminService.copyItemInto(chosen.get(i).item().getId(), quiz.getId(), i);
            // Its automatic chapter came from its place on the old paper: here it would point somewhere else.
            copy.placeInSection(null);
            copy.pointToEnChapter(chosen.get(i).chapter());
            itemRepository.save(copy);
        }
        return quiz.getId();
    }

    /**
     * The teacher's questions (an ADMIN's: all) on the chosen pages that can be asked live, one per statement, without
     * the ones the class has had - nor copies of them, so a question of an earlier ticket does not come back.
     */
    private List<Candidate> candidates(Long classId, Set<Long> pages) {
        Set<Long> had = quizzesTheClassHad(classId);
        Set<String> statements = had.isEmpty() ? new HashSet<>() : itemRepository.findByQuizIdIn(had).stream()
                .map(i -> normalized(i.getStatement())).collect(Collectors.toCollection(HashSet::new));
        Set<Long> own = new HashSet<>(scope.restricted() ? quizRepository.findIdsByTeacherId(scope.currentUserId())
                : quizRepository.findAllIds());
        own.removeAll(had);
        if (own.isEmpty()) {
            return new ArrayList<>();
        }
        // All of them: a question nobody linked is on the chapter its words are about, which only the resolver can say.
        List<QuizItem> items = itemRepository.findByQuizIdIn(own);
        Set<Long> reserved = new HashSet<>(jdbc.queryForList("select id from quizzes where school_class_id = :c",
                new MapSqlParameterSource("c", classId), Long.class));
        EnChapterLinks.Snapshot links = chapterLinks.snapshot();
        List<Candidate> onChapter = new ArrayList<>();
        Map<Long, List<QuizItem>> byQuiz = items.stream().collect(Collectors.groupingBy(i -> i.getQuiz().getId(),
                TreeMap::new, Collectors.toList()));
        // The class's own drafts last, so of two copies of a question the one kept is not theirs.
        List<Long> order = byQuiz.keySet().stream().sorted(Comparator.comparing(reserved::contains)).toList();
        for (Long quizId : order) {
            List<QuizItem> paper = byQuiz.get(quizId).stream()
                    .sorted(Comparator.comparingInt(QuizItem::getPosition).thenComparing(QuizItem::getId)).toList();
            EnChapterLinks.Resolved resolved = links.resolve(paper);
            for (QuizItem item : paper) {
                EnChapter chapter = resolved.itemChapter(item);
                if (chapter != null && pages.contains(chapter.getId())) {
                    onChapter.add(new Candidate(item, chapter, reserved.contains(quizId)));
                }
            }
        }
        List<Long> choices = onChapter.stream().map(Candidate::item)
                .filter(i -> i.getType() == QuizItemType.SINGLE_CHOICE).map(QuizItem::getId).toList();
        Map<Long, List<QuizOption>> options = choices.isEmpty() ? Map.of()
                : optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(choices)
                        .stream().collect(Collectors.groupingBy(o -> o.getItem().getId()));
        return onChapter.stream()
                .filter(c -> askable(c.item(), options.getOrDefault(c.item().getId(), List.of()))
                        && statements.add(normalized(c.item().getStatement())))
                .collect(Collectors.toCollection(ArrayList::new));
    }

    /** What a live session can ask ({@link LiveSessionService}), with its figure when it needs one. */
    private static boolean askable(QuizItem item, List<QuizOption> options) {
        return item.getPoints() > 0 && !item.isImageRequired()
                && (item.getType() == QuizItemType.SINGLE_CHOICE ? options.stream().anyMatch(QuizOption::isCorrect)
                : item.getType() == QuizItemType.NUMERIC && item.getNumericAnswer() != null);
    }

    /**
     * The tests whose questions the class has met or is about to: given as homework, published for it, run live with it,
     * or started by one of its students.
     */
    private Set<Long> quizzesTheClassHad(Long classId) {
        return new HashSet<>(jdbc.queryForList("""
                select quiz_id from assignments where school_class_id = :c
                union select quiz_id from live_sessions where school_class_id = :c
                union select id from quizzes where school_class_id = :c and status = 'PUBLISHED'
                union select a.quiz_id from quiz_attempts a join enrollments e on e.student_id = a.student_id
                       where e.school_class_id = :c
                """, new MapSqlParameterSource("c", classId), Long.class));
    }

    private static String normalized(String statement) {
        return statement == null ? "" : statement.strip().replaceAll("\\s+", " ");
    }
}
