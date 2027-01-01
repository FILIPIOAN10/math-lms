package ro.mathlms.live;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.common.AfterTransaction;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.live.LiveDtos.AcceptedDto;
import ro.mathlms.live.LiveDtos.AnswerRequest;
import ro.mathlms.live.LiveDtos.MyAnswerDto;
import ro.mathlms.live.LiveDtos.OptionCountDto;
import ro.mathlms.live.LiveDtos.OptionDto;
import ro.mathlms.live.LiveDtos.Phase;
import ro.mathlms.live.LiveDtos.QuestionDto;
import ro.mathlms.live.LiveDtos.QuestionReportDto;
import ro.mathlms.live.LiveDtos.ReportDto;
import ro.mathlms.live.LiveDtos.RevealDto;
import ro.mathlms.live.LiveDtos.RunningDto;
import ro.mathlms.live.LiveDtos.StartRequest;
import ro.mathlms.live.LiveDtos.StartedDto;
import ro.mathlms.live.LiveDtos.StudentReportDto;
import ro.mathlms.live.LiveDtos.StudentStateDto;
import ro.mathlms.live.LiveDtos.TeacherStateDto;
import ro.mathlms.live.LiveDtos.ValueCountDto;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.NumericAnswer;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * 7.1: a test run question by question in class. The session and every answer are rows (V106); what is happening now
 * - the phase, the question on screen, its deadline, who joined - is in Redis (a 4-hour TTL), shared by every backend
 * instance. A session its teacher did not end by then ends by itself. Only grilă and number questions are asked: an open
 * problem cannot be answered on a phone in seconds.
 *
 * <p>Access: the teacher of the class (an ADMIN: any) runs it; only a student of the class joins, with the 6-digit
 * code, and only a joined student reads its state or answers. Every miss is a 404. A question takes one answer per
 * student, while it is open; the answer key is only ever sent after the reveal.
 */
@Service
public class LiveSessionService {

    private static final Logger log = LoggerFactory.getLogger(LiveSessionService.class);

    static final Duration TTL = Duration.ofHours(4);
    /** An answer sent as the countdown ends still counts: the phone and the server do not share a clock. */
    static final long GRACE_MS = 1_000;
    /** How long the results stay on screen before the next question comes by itself. */
    static final long AUTO_NEXT_MS = 5_000;
    /**
     * Moves the live state on only if it is still where the caller saw it (same phase, same question): the teacher's
     * Space, the last answer and the clock may all try the same step at once, and a question must never be skipped.
     */
    private static final DefaultRedisScript<Long> MOVE_IF = new DefaultRedisScript<>(
            "if redis.call('HGET', KEYS[1], 'phase') ~= ARGV[1] or redis.call('HGET', KEYS[1], 'index') ~= ARGV[2] then\n"
                    + "  return 0\n"
                    + "end\n"
                    + "redis.call('HSET', KEYS[1], unpack(ARGV, 4))\n"
                    + "redis.call('PEXPIRE', KEYS[1], ARGV[3])\n"
                    + "return 1\n", Long.class);
    private static final String[] LETTERS = {"A", "B", "C", "D", "E", "F", "G", "H"};
    private static final SecureRandom RANDOM = new SecureRandom();

    private final TeacherScope scope;
    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final UserRepository userRepository;
    private final NamedParameterJdbcTemplate jdbc;
    private final StringRedisTemplate redis;
    private final LiveEvents events;
    private final Clock clock;
    private final TransactionTemplate transactions;
    /** The sessions whose last tick failed, so each failure is logged once. */
    private final Set<Long> failing = ConcurrentHashMap.newKeySet();

    public LiveSessionService(TeacherScope scope, QuizRepository quizRepository, QuizItemRepository itemRepository,
                              QuizOptionRepository optionRepository, QuizAttemptRepository attemptRepository,
                              ItemResponseRepository responseRepository, EnrollmentRepository enrollmentRepository,
                              UserRepository userRepository, NamedParameterJdbcTemplate jdbc, StringRedisTemplate redis,
                              LiveEvents events, Clock clock, PlatformTransactionManager transactionManager) {
        this.scope = scope;
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.userRepository = userRepository;
        this.jdbc = jdbc;
        this.redis = redis;
        this.events = events;
        this.clock = clock;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    // --- the session row and its live state ---

    private record Session(Long id, Long classId, String className, Long quizId, String quizTitle,
                           boolean exitTicket, String code,
                           Integer timerSeconds, Instant startedAt, Instant endedAt) {
    }

    /** The live state in Redis: what is on screen now. {@code revealedAt}: when the results went up (REVEAL only). */
    private record Live(Phase phase, int index, Long itemId, Long deadline, Long shownAt, Long revealedAt) {

        /** When the next question comes by itself: the results' time is up; never after the last question. */
        Long nextAt(int total) {
            return phase == Phase.REVEAL && revealedAt != null && index + 1 < total ? revealedAt + AUTO_NEXT_MS : null;
        }
    }

    private static String key(Long id) {
        return "live:" + id;
    }

    private static String joinedKey(Long id) {
        return "live:" + id + ":joined";
    }

    /** The students who pressed „Nu am înțeles” at the question on screen. */
    private static String helpKey(Long id) {
        return "live:" + id + ":help";
    }

    private static String codeKey(String code) {
        return "live:code:" + code;
    }

    private Optional<Session> session(Long id) {
        return jdbc.query("""
                select s.id, s.school_class_id, c.name as class_name, s.quiz_id, q.title as quiz_title,
                       q.exit_ticket, s.code,
                       s.timer_seconds, s.started_at, s.ended_at
                  from live_sessions s join school_classes c on c.id = s.school_class_id join quizzes q on q.id = s.quiz_id
                 where s.id = :id
                """, new MapSqlParameterSource("id", id), (rs, n) -> new Session(rs.getLong("id"),
                rs.getLong("school_class_id"), rs.getString("class_name"), rs.getLong("quiz_id"),
                rs.getString("quiz_title"), rs.getBoolean("exit_ticket"), rs.getString("code"), (Integer) rs.getObject("timer_seconds"),
                rs.getTimestamp("started_at").toInstant(),
                rs.getTimestamp("ended_at") == null ? null : rs.getTimestamp("ended_at").toInstant()))
                .stream().findFirst();
    }

    private Live live(Session session) {
        if (session.endedAt() != null) {
            return new Live(Phase.ENDED, -1, null, null, null, null);
        }
        Map<Object, Object> hash = redis.opsForHash().entries(key(session.id()));
        if (hash.isEmpty()) { // Redis lost it (restart): back to the lobby rather than a dead session
            Live lobby = new Live(Phase.LOBBY, -1, null, null, null, null);
            save(session.id(), lobby);
            return lobby;
        }
        return new Live(Phase.valueOf((String) hash.get("phase")), Integer.parseInt((String) hash.get("index")),
                longOrNull(hash.get("itemId")), longOrNull(hash.get("deadline")), longOrNull(hash.get("shownAt")),
                longOrNull(hash.get("revealedAt")));
    }

    private static Long longOrNull(Object value) {
        return value == null || ((String) value).isEmpty() ? null : Long.valueOf((String) value);
    }

    private static Map<String, String> fields(Live live) {
        Map<String, String> hash = new LinkedHashMap<>();
        hash.put("phase", live.phase().name());
        hash.put("index", String.valueOf(live.index()));
        hash.put("itemId", live.itemId() == null ? "" : live.itemId().toString());
        hash.put("deadline", live.deadline() == null ? "" : live.deadline().toString());
        hash.put("shownAt", live.shownAt() == null ? "" : live.shownAt().toString());
        hash.put("revealedAt", live.revealedAt() == null ? "" : live.revealedAt().toString());
        return hash;
    }

    private void save(Long id, Live live) {
        redis.opsForHash().putAll(key(id), fields(live));
        redis.expire(key(id), TTL);
    }

    /** Saves {@code next} only if the state is still {@code from} (see MOVE_IF); false: someone else moved it first. */
    private boolean move(Long id, Live from, Live next) {
        List<String> args = new ArrayList<>(List.of(from.phase().name(), String.valueOf(from.index()),
                String.valueOf(TTL.toMillis())));
        fields(next).forEach((k, v) -> {
            args.add(k);
            args.add(v);
        });
        return Long.valueOf(1).equals(redis.execute(MOVE_IF, List.of(key(id)), args.toArray()));
    }

    /** The questions asked live, in the test's order: grile with a right option and number questions with a number. */
    private List<QuizItem> questions(Long quizId) {
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(quizId);
        Map<Long, List<QuizOption>> options = options(items);
        return items.stream().filter(i -> i.getPoints() > 0).filter(i -> switch (i.getType()) {
            case SINGLE_CHOICE -> options.getOrDefault(i.getId(), List.of()).stream().anyMatch(QuizOption::isCorrect);
            case NUMERIC -> i.getNumericAnswer() != null;
            default -> false;
        }).toList();
    }

    private Map<Long, List<QuizOption>> options(List<QuizItem> items) {
        if (items.isEmpty()) {
            return Map.of();
        }
        return optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(items.stream().map(QuizItem::getId).toList())
                .stream().collect(Collectors.groupingBy(o -> o.getItem().getId()));
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Sesiunea nu există.");
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    // --- the teacher ---

    /** The teacher's session (an ADMIN: any); another teacher's, or none, is a 404. */
    private Session teachersSession(Long id) {
        Session session = session(id).orElseThrow(LiveSessionService::notFound);
        scope.requireClass(session.classId());
        return session;
    }

    /**
     * Holds the session's row until the transaction ends: whoever moves the session (an answer, the results, the next
     * question, the end, the clock) does it alone, so an answer cannot slip in between a phase check and the results.
     * Taken before the session is read, so what is read after it is current.
     */
    private void lock(Long id) {
        jdbc.queryForList("select id from live_sessions where id = :id for update",
                new MapSqlParameterSource("id", id));
    }

    private Session running(Long id) {
        Session session = teachersSession(id);
        if (session.endedAt() != null) {
            throw conflict("Sesiunea s-a încheiat.");
        }
        return session;
    }

    /** Not one transaction: a code another session took in the meantime only means drawing another one. */
    public StartedDto start(StartRequest request) {
        scope.requireClass(request.classId());
        scope.requireQuiz(request.quizId());
        Quiz quiz = quizRepository.findById(request.quizId()).orElseThrow(LiveSessionService::notFound);
        if (quiz.getSchoolClass() != null && !Objects.equals(quiz.getSchoolClass().getId(), request.classId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Testul e al altei clase.");
        }
        if (questions(quiz.getId()).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Testul nu are întrebări grilă sau cu răspuns numeric: acestea se pot da live.");
        }
        for (int tries = 0; tries < 20; tries++) {
            String code = String.format("%06d", RANDOM.nextInt(1_000_000));
            if (Boolean.TRUE.equals(jdbc.queryForObject(
                    "select exists (select 1 from live_sessions where code = :code and ended_at is null)",
                    new MapSqlParameterSource("code", code), Boolean.class))) {
                continue;
            }
            try {
                Long id = jdbc.queryForObject("""
                        insert into live_sessions (teacher_id, school_class_id, quiz_id, code, timer_seconds)
                        values (:teacher, :classId, :quizId, :code, :timer) returning id
                        """, new MapSqlParameterSource("teacher", scope.currentUserId())
                        .addValue("classId", request.classId()).addValue("quizId", quiz.getId())
                        .addValue("code", code).addValue("timer", request.timerSeconds()), Long.class);
                save(id, new Live(Phase.LOBBY, -1, null, null, null, null));
                redis.opsForValue().set(codeKey(code), id.toString(), TTL);
                return new StartedDto(id, code);
            } catch (DuplicateKeyException taken) {
                // the code names another running session: draw again
            }
        }
        throw conflict("Nu am găsit un cod liber; încearcă din nou.");
    }

    /** The caller's own sessions still running, newest first: the way back to one whose page was closed. */
    @Transactional(readOnly = true)
    public List<RunningDto> mine() {
        return scope.keepOwnedClasses(jdbc.query("""
                select s.id, q.title, s.school_class_id, c.name, s.started_at
                  from live_sessions s join school_classes c on c.id = s.school_class_id join quizzes q on q.id = s.quiz_id
                 where s.teacher_id = :teacher and s.ended_at is null and s.started_at > :since and c.archived_at is null
                 order by s.started_at desc
                """, new MapSqlParameterSource("teacher", scope.currentUserId()).addValue("since", oldestRunning()),
                (rs, n) -> new RunningDto(rs.getLong("id"), rs.getString("title"), rs.getLong("school_class_id"),
                        rs.getString("name"), rs.getTimestamp("started_at").toInstant())), RunningDto::classId);
    }

    /** A session started before this has lost its live state: it can only be ended. */
    private Timestamp oldestRunning() {
        return Timestamp.from(clock.instant().minus(TTL));
    }

    /** The next question (the first one from the lobby). There is none after the last: end the session then. */
    @Transactional
    public TeacherStateDto next(Long id) {
        lock(id);
        Session session = running(id);
        Live now = live(session);
        List<QuizItem> questions = questions(session.quizId());
        int index = now.index() + 1;
        if (index >= questions.size()) {
            throw conflict("Nu mai sunt întrebări: încheie sesiunea.");
        }
        show(session, now, index, questions.get(index).getId());
        return teacherState(id);
    }

    /** Puts a question on screen, unless someone else moved the session on first (then nothing happens). */
    private boolean show(Session session, Live from, int index, Long itemId) {
        long at = clock.millis();
        Long deadline = session.timerSeconds() == null ? null : at + session.timerSeconds() * 1000L;
        if (!move(session.id(), from, new Live(Phase.QUESTION, index, itemId, deadline, at, null))) {
            return false;
        }
        if (from.index() != index) { // „Mai discutăm” keeps them: the same question is explained again
            redis.delete(helpKey(session.id()));
        }
        events.publish(session.id(), "phase", Map.of("phase", Phase.QUESTION.name(), "index", index), false);
        return true;
    }

    /** Shows the results of the open question, unless they are already up (then false). */
    private boolean showResults(Long id, Live now) {
        if (now.phase() != Phase.QUESTION || !move(id, now,
                new Live(Phase.REVEAL, now.index(), now.itemId(), now.deadline(), now.shownAt(), clock.millis()))) {
            return false;
        }
        // After the last answer is saved: whoever reads the results on this event must find it among them.
        AfterTransaction.afterCommit(() ->
                events.publish(id, "phase", Map.of("phase", Phase.REVEAL.name(), "index", now.index()), false));
        return true;
    }

    /**
     * Every second, for each running session: the results go up once everyone answered or the time is up (the grace
     * second included), and the next question comes {@link #AUTO_NEXT_MS} after them. The teacher's Space only goes
     * faster.
     */
    @Scheduled(fixedDelayString = "${app.live.tick-ms:1000}", initialDelayString = "${app.live.tick-initial-delay-ms:1000}")
    public void tick() {
        List<Long> running = jdbc.queryForList(
                "select id from live_sessions where ended_at is null and started_at > :since order by id",
                new MapSqlParameterSource("since", oldestRunning()), Long.class);
        for (Long id : running) {
            try {
                transactions.executeWithoutResult(status -> tick(id));
                failing.remove(id);
            } catch (RuntimeException e) {
                if (failing.add(id)) { // the other lessons go on; said once, not every second
                    log.error("Live session {} could not be moved on", id, e);
                }
            }
        }
    }

    /**
     * Ends the sessions whose teacher never did (the laptop closed when the bell rang). They cannot go on after
     * {@link #TTL}, and until a session ends its answers are in nobody's history.
     */
    @Scheduled(fixedDelayString = "${app.live.close-forgotten-ms:600000}",
            initialDelayString = "${app.live.close-forgotten-initial-delay-ms:60000}")
    public void closeForgotten() {
        List<Long> forgotten = jdbc.queryForList(
                "select id from live_sessions where ended_at is null and started_at <= :since order by id",
                new MapSqlParameterSource("since", oldestRunning()), Long.class);
        for (Long id : forgotten) {
            try {
                transactions.executeWithoutResult(status -> session(id).ifPresent(this::close));
                log.info("Live session {} ended by itself: its teacher never did", id);
            } catch (RuntimeException e) {
                log.error("Live session {} could not be ended", id, e); // the others still are; this one next time
            }
        }
    }

    /** One session's tick, in its own transaction holding the session's row (see {@link #lock}). */
    private void tick(Long id) {
        lock(id);
        long at = clock.millis();
        Session session = session(id).orElse(null);
        if (session == null || session.endedAt() != null || !Boolean.TRUE.equals(redis.hasKey(key(id)))) {
            return; // no live state (Redis lost it): nothing to move on
        }
        Live now = live(session);
        if (now.phase() == Phase.QUESTION && now.itemId() != null
                && ((now.deadline() != null && at > now.deadline() + GRACE_MS) || (!reopened(id, now.itemId()) && everyoneAnswered(id, now.itemId())))) {
            showResults(id, now);
        } else if (now.phase() == Phase.REVEAL) {
            List<QuizItem> questions = questions(session.quizId());
            Long nextAt = now.nextAt(questions.size());
            if (nextAt != null && at >= nextAt) {
                show(session, now, now.index() + 1, questions.get(now.index() + 1).getId());
            }
        }
    }

    /**
     * A question the teacher opened again („Mai discutăm”) runs its whole countdown: everyone has answered it already,
     * so "everyone answered" would close it at once. The mark stays until the next question (another item id).
     */
    private boolean reopened(Long id, Long itemId) {
        Object item = redis.opsForHash().get(key(id), "reopenedItem");
        return item != null && item.toString().equals(String.valueOf(itemId));
    }

    /** Every student who joined has answered the question (and someone joined). */
    private boolean everyoneAnswered(Long id, Long itemId) {
        int joined = joined(id).size();
        return joined > 0 && count(id, itemId) >= joined;
    }

    @Transactional
    public TeacherStateDto reveal(Long id) {
        lock(id);
        Session session = running(id);
        Live now = live(session);
        if (!showResults(id, now)) {
            throw conflict("Nicio întrebare deschisă.");
        }
        return teacherState(id);
    }

    /** „Mai discutăm”: the question opens again (a new countdown); the answers given stay as they were. */
    @Transactional
    public TeacherStateDto reopen(Long id) {
        lock(id);
        Session session = running(id);
        Live now = live(session);
        if (now.phase() != Phase.REVEAL) {
            throw conflict("Redeschizi o întrebare după ce ai arătat rezultatele.");
        }
        show(session, now, now.index(), now.itemId());
        // after show(): MOVE_IF only sets its own fields, so the mark is kept
        redis.opsForHash().put(key(id), "reopenedItem", String.valueOf(now.itemId()));
        return teacherState(id);
    }

    @Transactional
    public ReportDto end(Long id) {
        if (!close(running(id))) {
            throw conflict("Sesiunea s-a încheiat.");
        }
        return report(id);
    }

    /**
     * Ends a session, unless it ended meanwhile (then false). Each student who answered gets a practice attempt of the
     * test with their answers, marked and handed in when the last one was given - so the session counts in their mastery
     * and history on the day of the lesson, never in the gradebook.
     */
    private boolean close(Session session) {
        Long id = session.id();
        // Only one end gets through (a double tap on „Încheie”): the second waits for the first and finds it ended.
        int closed = jdbc.update("update live_sessions set ended_at = :now where id = :id and ended_at is null",
                new MapSqlParameterSource("now", Timestamp.from(clock.instant())).addValue("id", id));
        if (closed == 0) {
            return false;
        }
        Quiz quiz = quizRepository.findById(session.quizId()).orElseThrow(LiveSessionService::notFound);
        Map<Long, QuizItem> items = questions(session.quizId()).stream()
                .collect(Collectors.toMap(QuizItem::getId, i -> i, (a, b) -> a, LinkedHashMap::new));
        Map<Long, QuizOption> optionsById = options(new ArrayList<>(items.values())).values().stream()
                .flatMap(List::stream).collect(Collectors.toMap(QuizOption::getId, o -> o));
        Map<Long, List<Map<String, Object>>> byStudent = jdbc.queryForList(
                        "select student_id, item_id, option_id, value_text, correct, answered_at from live_answers"
                                + " where session_id = :id",
                        new MapSqlParameterSource("id", id)).stream()
                .collect(Collectors.groupingBy(r -> ((Number) r.get("student_id")).longValue()));
        byStudent.forEach((studentId, answers) -> {
            User student = userRepository.findById(studentId).orElse(null);
            if (student == null || student.isErased()) {
                return;
            }
            QuizAttempt attempt = attemptRepository.save(
                    new QuizAttempt(quiz, student, session.startedAt(), AttemptMode.PRACTICE));
            for (Map<String, Object> answer : answers) {
                QuizItem item = items.get(((Number) answer.get("item_id")).longValue());
                if (item == null) {
                    continue;
                }
                ItemResponse response = new ItemResponse(attempt, item);
                Number optionId = (Number) answer.get("option_id");
                if (item.getType() == QuizItemType.SINGLE_CHOICE && optionId != null
                        && optionsById.containsKey(optionId.longValue())) {
                    response.answerSingleChoice(optionsById.get(optionId.longValue()));
                } else if (item.getType() == QuizItemType.NUMERIC) {
                    response.answerNumeric((String) answer.get("value_text"), null, null);
                }
                boolean correct = Boolean.TRUE.equals(answer.get("correct"));
                response.gradeAuto(correct, correct ? item.getPoints() : 0);
                responseRepository.save(response);
            }
            attempt.submit(answers.stream().map(answer -> ((Timestamp) answer.get("answered_at")).toInstant())
                    .max(Comparator.naturalOrder()).orElseThrow());
            attempt.completePractice();
            attemptRepository.save(attempt);
            jdbc.update("update quiz_attempts set live_session_id = :id where id = :attempt",
                    new MapSqlParameterSource("id", id).addValue("attempt", attempt.getId()));
        });
        // Only once ended_at is committed: a phone that reads its state on "ended" must already see the end (and be
        // let in through its answers), not a running session whose joined set is gone (a 404).
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                redis.delete(List.of(key(id), joinedKey(id), helpKey(id), codeKey(session.code())));
                events.publish(id, "ended", Map.of(), false);
            }
        });
        return true;
    }

    @Transactional(readOnly = true)
    public TeacherStateDto teacherState(Long id) {
        Session session = teachersSession(id);
        Live now = live(session);
        List<QuizItem> questions = questions(session.quizId());
        List<String> joined = names(joined(id));
        QuizItem item = now.itemId() == null ? null
                : questions.stream().filter(i -> i.getId().equals(now.itemId())).findFirst().orElse(null);
        Map<Long, List<QuizOption>> options = item == null ? Map.of() : options(List.of(item));
        int answered = item == null ? 0 : count(id, item.getId());
        RevealDto reveal = now.phase() == Phase.REVEAL && item != null
                ? reveal(id, item, options.getOrDefault(item.getId(), List.of())) : null;
        return new TeacherStateDto(id, session.endedAt() == null ? session.code() : null, session.className(),
                session.quizTitle(), now.phase(), now.index(), questions.size(),
                item == null ? null : question(item, options.getOrDefault(item.getId(), List.of())),
                now.deadline(), session.timerSeconds(), joined, answered, reveal, now.nextAt(questions.size()),
                names(members(helpKey(id))));
    }

    private int count(Long id, Long itemId) {
        Integer n = jdbc.queryForObject("select count(*) from live_answers where session_id = :id and item_id = :item",
                new MapSqlParameterSource("id", id).addValue("item", itemId), Integer.class);
        return n == null ? 0 : n;
    }

    private RevealDto reveal(Long id, QuizItem item, List<QuizOption> options) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "select option_id, value_text, correct from live_answers where session_id = :id and item_id = :item",
                new MapSqlParameterSource("id", id).addValue("item", item.getId()));
        int correct = (int) rows.stream().filter(r -> Boolean.TRUE.equals(r.get("correct"))).count();
        Long correctOption = options.stream().filter(QuizOption::isCorrect).map(QuizOption::getId).findFirst().orElse(null);
        List<OptionCountDto> counts = new ArrayList<>();
        for (int i = 0; i < options.size(); i++) {
            QuizOption option = options.get(i);
            int n = (int) rows.stream().filter(r -> r.get("option_id") != null
                    && ((Number) r.get("option_id")).longValue() == option.getId()).count();
            counts.add(new OptionCountDto(option.getId(), letter(i), option.getText(), n, option.isCorrect()));
        }
        List<ValueCountDto> wrong = item.getType() == QuizItemType.NUMERIC
                ? wrongValues(rows.stream().filter(r -> !Boolean.TRUE.equals(r.get("correct")))
                        .map(r -> (String) r.get("value_text")).filter(Objects::nonNull).toList())
                : List.of();
        return new RevealDto(item.getId(), rows.size(), correct, correctOption,
                item.getType() == QuizItemType.NUMERIC ? item.getNumericAnswer() : null, counts, wrong);
    }

    /**
     * The five most common wrong numbers, the same number however it was written ("0,75", "3/4", "0.75") counted
     * together under its first spelling; what is not a number at all is grouped by its text.
     */
    static List<ValueCountDto> wrongValues(List<String> values) {
        Map<String, String> label = new LinkedHashMap<>();
        Map<String, Integer> count = new HashMap<>();
        for (String value : values) {
            String written = value.strip();
            String group = NumericAnswer.parse(written).map(NumericAnswer::key).orElse("text:" + written);
            label.putIfAbsent(group, written);
            count.merge(group, 1, Integer::sum);
        }
        return label.keySet().stream()
                .sorted(Comparator.comparing((String g) -> -count.get(g)))
                .limit(5).map(g -> new ValueCountDto(label.get(g), count.get(g))).toList();
    }

    @Transactional(readOnly = true)
    public ReportDto report(Long id) {
        Session session = teachersSession(id);
        List<QuizItem> questions = questions(session.quizId());
        List<QuestionReportDto> perQuestion = new ArrayList<>();
        for (QuizItem item : questions) {
            Map<String, Object> row = jdbc.queryForMap("""
                    select count(*) as answered, count(*) filter (where correct) as correct
                      from live_answers where session_id = :id and item_id = :item
                    """, new MapSqlParameterSource("id", id).addValue("item", item.getId()));
            perQuestion.add(new QuestionReportDto(item.getId(), item.getStatement(),
                    ((Number) row.get("answered")).intValue(), ((Number) row.get("correct")).intValue()));
        }
        List<StudentReportDto> students = jdbc.query("""
                select a.student_id, u.full_name, count(*) as answered, count(*) filter (where a.correct) as correct
                  from live_answers a join users u on u.id = a.student_id
                 where a.session_id = :id
                 group by a.student_id, u.full_name
                 order by correct desc, u.full_name
                """, new MapSqlParameterSource("id", id), (rs, n) -> new StudentReportDto(rs.getLong("student_id"),
                rs.getString("full_name"), rs.getInt("answered"), rs.getInt("correct")));
        return new ReportDto(id, session.quizTitle(), session.classId(), session.className(), session.exitTicket(),
                questions.size(), perQuestion, students);
    }

    // --- the student ---

    private User student(String email) {
        return userRepository.findByEmail(email).orElseThrow(LiveSessionService::notFound);
    }

    /** Joins with the code: only a student of the session's class, while it runs. Anything else is a 404. */
    public LiveDtos.JoinedDto join(String code, String email) {
        User student = student(email);
        String cached = redis.opsForValue().get(codeKey(code));
        Long id = cached != null ? Long.valueOf(cached) : jdbc.query(
                "select id from live_sessions where code = :code and ended_at is null",
                new MapSqlParameterSource("code", code), (rs, n) -> rs.getLong("id")).stream().findFirst().orElse(null);
        if (id == null) {
            throw notFound();
        }
        Session session = session(id).orElseThrow(LiveSessionService::notFound);
        if (session.endedAt() != null
                || !enrollmentRepository.attends(student.getId(), session.classId())) {
            throw notFound();
        }
        Long added = redis.opsForSet().add(joinedKey(id), student.getId().toString());
        redis.expire(joinedKey(id), TTL);
        if (added != null && added > 0) {
            events.publish(id, "joined", Map.of("count", joined(id).size()), true);
        }
        return new LiveDtos.JoinedDto(id);
    }

    /**
     * „Nu am înțeles”, pressed or taken back at the question on screen (open, or with its results up). The projector
     * hears how many; the names are only in the teacher's own state.
     */
    public void help(Long id, String email, boolean on) {
        User student = student(email);
        Session session = studentsSession(id, student);
        Phase phase = live(session).phase();
        if (phase != Phase.QUESTION && phase != Phase.REVEAL) {
            throw conflict("Nu e nicio întrebare pe ecran.");
        }
        String who = student.getId().toString();
        Long changed = on ? redis.opsForSet().add(helpKey(id), who) : redis.opsForSet().remove(helpKey(id), who);
        redis.expire(helpKey(id), TTL);
        if (changed != null && changed > 0) {
            events.publish(id, "help", Map.of("count", members(helpKey(id)).size()), true);
        }
    }

    private Set<Long> joined(Long id) {
        return members(joinedKey(id));
    }

    private Set<Long> members(String key) {
        Set<String> members = redis.opsForSet().members(key);
        return members == null ? Set.of() : members.stream().map(Long::valueOf).collect(Collectors.toSet());
    }

    private List<String> names(Set<Long> ids) {
        if (ids.isEmpty()) {
            return List.of();
        }
        return userRepository.findAllById(ids).stream().map(User::getFullName)
                .sorted(String.CASE_INSENSITIVE_ORDER).toList();
    }

    /** The joined student's session; one they did not join (or that ended before they joined) is a 404. */
    private Session studentsSession(Long id, User student) {
        Session session = session(id).orElseThrow(LiveSessionService::notFound);
        boolean joined = session.endedAt() == null
                ? Boolean.TRUE.equals(redis.opsForSet().isMember(joinedKey(id), student.getId().toString()))
                : participated(id, student.getId());
        if (!joined) {
            throw notFound();
        }
        return session;
    }

    private boolean participated(Long id, Long studentId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists (select 1 from live_answers where session_id = :id and student_id = :s)",
                new MapSqlParameterSource("id", id).addValue("s", studentId), Boolean.class));
    }

    /** Checks the student may follow this session (for their event stream). */
    public void requireJoined(Long id, String email) {
        studentsSession(id, student(email));
    }

    /** Checks the teacher may follow this session (for the projector's event stream). */
    public void requireTeacher(Long id) {
        teachersSession(id);
    }

    @Transactional(readOnly = true)
    public StudentStateDto studentState(Long id, String email) {
        User student = student(email);
        Session session = studentsSession(id, student);
        Live now = live(session);
        List<QuizItem> questions = questions(session.quizId());
        QuizItem item = now.itemId() == null ? null
                : questions.stream().filter(i -> i.getId().equals(now.itemId())).findFirst().orElse(null);
        if (item == null || now.phase() == Phase.LOBBY || now.phase() == Phase.ENDED) {
            return new StudentStateDto(id, session.quizTitle(), now.phase(), now.index(), questions.size(), null, null,
                    null, null, null, null, false);
        }
        List<QuizOption> options = options(List.of(item)).getOrDefault(item.getId(), List.of());
        boolean revealed = now.phase() == Phase.REVEAL;
        MyAnswerDto mine = jdbc.query("""
                select option_id, value_text, correct from live_answers
                 where session_id = :id and item_id = :item and student_id = :s
                """, new MapSqlParameterSource("id", id).addValue("item", item.getId()).addValue("s", student.getId()),
                (rs, n) -> new MyAnswerDto((Long) rs.getObject("option_id", Long.class), rs.getString("value_text"),
                        revealed ? rs.getBoolean("correct") : null)).stream().findFirst().orElse(null);
        return new StudentStateDto(id, session.quizTitle(), now.phase(), now.index(), questions.size(),
                question(item, options), now.deadline(), mine,
                revealed ? options.stream().filter(QuizOption::isCorrect).map(QuizOption::getId).findFirst().orElse(null)
                        : null,
                revealed && item.getType() == QuizItemType.NUMERIC ? item.getNumericAnswer() : null,
                now.nextAt(questions.size()),
                Boolean.TRUE.equals(redis.opsForSet().isMember(helpKey(id), student.getId().toString())));
    }

    /**
     * One answer to the question on screen, while it is open and before its deadline; the first answer stays (a second
     * one is ignored: {@code accepted} false). Another question, or a closed one, is a 409.
     */
    @Transactional
    public AcceptedDto answer(Long id, String email, AnswerRequest request) {
        User student = student(email);
        lock(id);
        Session session = studentsSession(id, student);
        if (session.endedAt() != null) {
            throw conflict("Sesiunea s-a încheiat.");
        }
        Live now = live(session);
        if (now.phase() != Phase.QUESTION || !Objects.equals(now.itemId(), request.itemId())) {
            throw conflict("Întrebarea nu mai primește răspunsuri.");
        }
        long at = clock.millis();
        if (now.deadline() != null && at > now.deadline() + GRACE_MS) {
            throw conflict("Timpul pentru această întrebare a expirat.");
        }
        QuizItem item = itemRepository.findById(request.itemId()).orElseThrow(LiveSessionService::notFound);
        Long optionId = null;
        String value = null;
        boolean correct;
        if (item.getType() == QuizItemType.SINGLE_CHOICE) {
            QuizOption option = options(List.of(item)).getOrDefault(item.getId(), List.of()).stream()
                    .filter(o -> o.getId().equals(request.optionId())).findFirst()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Alege una dintre variante."));
            optionId = option.getId();
            correct = option.isCorrect();
        } else {
            value = request.value() == null ? "" : request.value().strip();
            if (value.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Scrie un număr.");
            }
            correct = NumericAnswer.same(value, item.getNumericAnswer());
        }
        int inserted = jdbc.update("""
                insert into live_answers (session_id, item_id, student_id, option_id, value_text, correct, ms_taken)
                values (:id, :item, :s, :option, :value, :correct, :ms)
                on conflict do nothing
                """, new MapSqlParameterSource("id", id).addValue("item", item.getId()).addValue("s", student.getId())
                .addValue("option", optionId).addValue("value", value).addValue("correct", correct)
                .addValue("ms", now.shownAt() == null ? null : (int) Math.min(Integer.MAX_VALUE, at - now.shownAt())));
        if (inserted > 0) {
            // Only once it is saved: the projector reads the state on this event, and no other one would correct it.
            int answered = count(id, item.getId());
            AfterTransaction.afterCommit(() -> events.publish(id, "count", Map.of("answered", answered), true));
            if (!reopened(id, item.getId()) && everyoneAnswered(id, item.getId())) {
                showResults(id, now); // the last one answered: nobody waits for the clock
            }
        }
        return new AcceptedDto(inserted > 0);
    }

    // --- shared ---

    private static String letter(int index) {
        return index < LETTERS.length ? LETTERS[index] : String.valueOf(index + 1);
    }

    private static QuestionDto question(QuizItem item, List<QuizOption> options) {
        List<OptionDto> shown = new ArrayList<>();
        for (int i = 0; i < options.size(); i++) {
            shown.add(new OptionDto(options.get(i).getId(), letter(i), options.get(i).getText()));
        }
        return new QuestionDto(item.getId(), item.getType(), item.getStatement(), item.getImageKey(), shown);
    }
}
