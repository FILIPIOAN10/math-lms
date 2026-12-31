package ro.mathlms.review;

import ro.mathlms.gamification.BadgeCode;
import ro.mathlms.gamification.BadgeService;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.enchapter.EnChapterLinkDto;
import ro.mathlms.quiz.AnswerKeys;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.Confidence;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizItemHintRepository;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.QuizStatus;
import ro.mathlms.review.LeitnerEngine.Card;
import ro.mathlms.review.LeitnerEngine.Event;
import ro.mathlms.review.ReviewDtos.CalibrationDto;
import ro.mathlms.review.ReviewDtos.ReviewQuestionDto;
import ro.mathlms.review.ReviewDtos.ReviewResultDto;
import ro.mathlms.review.ReviewDtos.ReviewStatusDto;
import ro.mathlms.review.ReviewDtos.ReviewTodayDto;
import ro.mathlms.review.ReviewDtos.StudentReviewStatusDto;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/**
 * E4 spaced repetition - the daily review. Rules, decided with the teacher:
 * <ul>
 *   <li>the pool is every MULTIPLE-CHOICE question the student answered in a practice or in a handed-in test (its
 *       answers are on their result page anyway) - never one of a test still being written, never an open item, and
 *       one of a test they may still hand in again only after their last attempt ({@link AnswerKeys});</li>
 *   <li>Leitner boxes of 1, 3, 7, 14 and 30 days ({@link LeitnerEngine}); the reviews themselves move the boxes too;</li>
 *   <li>at most {@value #DAILY_LIMIT} a day, the longest-waiting first; a quiz the teacher unpublished leaves the queue;</li>
 *   <li>before "Verifică" the student may say how sure they are ({@link Confidence}, V68): never graded, but a right
 *       answer tapped "Am ghicit" keeps its box, and the "Știu sigur" ones feed the calibration line;</li>
 *   <li>today's questions come mixed ({@link Interleaving}): two from the same test or EN chapter do not follow each
 *       other when it can be avoided - which ones come is not changed, only their order;</li>
 *   <li>a question asked again in a later homework (V124) stays one card, whichever copy was answered.</li>
 * </ul>
 * Nothing about the queue is stored: each question's box and due date are replayed from the answers, so they can never
 * disagree with them. Only the review answers themselves are written ({@code review_answers}, V22).
 */
@Service
public class ReviewService {

    public static final int DAILY_LIMIT = 10;
    /** The school's day: a review at 00:30 in Bucharest belongs to that day, not to the previous UTC day. */
    public static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");

    private final UserRepository userRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final QuizRepository quizRepository;
    private final QuizAttemptRepository attemptRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final PracticeQuestions practiceQuestions;
    private final ItemResponseRepository responseRepository;
    private final ReviewAnswerRepository reviewAnswerRepository;
    private final EnChapterLinks enChapterLinks;
    private final Clock clock;
    private final AnswerKeys answerKeys;
    private final BadgeService badges;
    private final ro.mathlms.mistakes.MistakeNotebookService mistakes;

    public ReviewService(UserRepository userRepository, EnrollmentRepository enrollmentRepository,
                         QuizRepository quizRepository, QuizAttemptRepository attemptRepository,
                         QuizItemRepository itemRepository, QuizOptionRepository optionRepository,
                         ItemResponseRepository responseRepository, ReviewAnswerRepository reviewAnswerRepository,
                         EnChapterLinks enChapterLinks, Clock clock, QuizItemHintRepository hintRepository,
                         BadgeService badges, ro.mathlms.mistakes.MistakeNotebookService mistakes) {
        this.badges = badges;
        this.mistakes = mistakes;
        this.practiceQuestions = new PracticeQuestions(optionRepository, hintRepository);
        this.userRepository = userRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.quizRepository = quizRepository;
        this.attemptRepository = attemptRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.responseRepository = responseRepository;
        this.reviewAnswerRepository = reviewAnswerRepository;
        this.enChapterLinks = enChapterLinks;
        this.clock = clock;
        this.answerKeys = new AnswerKeys(quizRepository);
    }

    // ---------------------------------------------------------------- the student

    @Transactional(readOnly = true)
    public ReviewTodayDto today(String studentEmail) {
        User student = requireStudent(studentEmail);
        State state = stateOf(List.of(student.getId())).get(student.getId());
        List<ReviewQuestionDto> questions = cards(state, state.queue());
        return new ReviewTodayDto(DAILY_LIMIT, state.doneToday(), questions.size(), state.streak(),
                state.cards().size(), state.mastered(), questions, new CalibrationDto(state.sure(), state.sureCorrect()));
    }

    /** Answers one question of today's queue without saying how sure: see the four-argument form. */
    @Transactional
    public ReviewResultDto answer(String studentEmail, Long itemId, Long optionId) {
        return answer(studentEmail, itemId, optionId, null);
    }

    /**
     * Answers one question of today's queue; anything else (not due, over the limit, not a card) is a 409.
     * {@code confidence} (null = not said) is stored with the answer: a right answer tapped "Am ghicit" keeps the card
     * in its box.
     */
    @Transactional
    public ReviewResultDto answer(String studentEmail, Long itemId, Long optionId, Confidence confidence) {
        User student = requireStudent(studentEmail);
        // One answer at a time: a double tap waits here, then finds the question already answered and out of the queue.
        userRepository.lockById(student.getId());
        State state = stateOf(List.of(student.getId())).get(student.getId());
        if (!state.queue().contains(itemId)) {
            throw new InvalidReviewException("Întrebarea nu e de recapitulat azi.");
        }
        QuizItem item = state.items().get(itemId);
        QuizOption chosen = optionRepository.findById(optionId)
                .filter(o -> o.getItem().getId().equals(itemId))
                .orElseThrow(() -> new InvalidReviewException("Varianta nu aparține acestei întrebări."));
        Instant now = Instant.now(clock);
        reviewAnswerRepository.save(new ReviewAnswer(student, item, chosen, chosen.isCorrect(), now, confidence));
        // The mistake notebook (6.1): a wrong review answer goes in; a right one (not a guess) counts towards learned.
        if (!chosen.isCorrect()) {
            mistakes.recordWrong(student.getId(), itemId, ro.mathlms.mistakes.MistakeSource.REVIEW, null);
        } else if (confidence != Confidence.GUESS) {
            mistakes.recordCorrect(student.getId(), itemId);
        }
        awardStreak(student, state);

        Card before = state.cards().get(itemId);
        // The same rule the replay applies to the stored answer, so this reply and tomorrow's queue cannot disagree.
        Card after = LeitnerEngine.next(before, chosen.isCorrect(), confidence == Confidence.GUESS, today());
        Long correctOptionId = optionRepository.findByItemIdOrderByPosition(itemId).stream()
                .filter(QuizOption::isCorrect).map(QuizOption::getId).findFirst().orElse(null);
        EnChapterLinkDto lesson = chosen.isCorrect() ? null
                : enChapterLinks.resolve(itemRepository.findByQuizIdOrderByPosition(item.getQuiz().getId())).linkOf(item);
        return new ReviewResultDto(chosen.isCorrect(), correctOptionId, item.getSolution(), before.box(), after.box(),
                after.dueOn(), chosen.isCorrect() ? null : chosen.getMistake(), lesson, item.getVideoId());
    }

    // ---------------------------------------------------------------- "Încă 5": practice beyond today's queue

    /** How many questions one "Încă 5" brings. */
    public static final int EXTRA_BATCH = 5;

    /**
     * More questions once today's review is done ("Gata pe azi" no longer ends the session): up to {@value #EXTRA_BATCH}
     * of the student's other cards - due ones left over by the daily limit first, then the lowest box, then the soonest
     * due - skipping {@code seen} (the ones already shown in this session). Empty while today's queue still has
     * questions: those come first. Answering them stores nothing ({@link #answerExtra}).
     */
    @Transactional(readOnly = true)
    public List<ReviewQuestionDto> extra(String studentEmail, java.util.Collection<Long> seen) {
        User student = requireStudent(studentEmail);
        State state = stateOf(List.of(student.getId())).get(student.getId());
        if (!state.queue().isEmpty()) {
            return List.of();
        }
        Set<Long> skip = seen == null ? Set.of() : Set.copyOf(seen);
        return cards(state, state.ahead().stream()
                .filter(itemId -> !skip.contains(itemId))
                .limit(EXTRA_BATCH)
                .toList());
    }

    /** The cards of these items, each showing its box (options and hints in one query each, see PracticeQuestions). */
    private List<ReviewQuestionDto> cards(State state, List<Long> itemIds) {
        return practiceQuestions.of(itemIds.stream().map(state.items()::get).toList(),
                item -> state.cards().get(item.getId()).box());
    }

    /**
     * Checks an "Încă 5" answer without storing it: the box, the next date, today's count and the streak stay as they
     * were - answering a card ahead of time must not promote it (spacing only works if the gaps are real). Only one of
     * the student's own cards; anything else is a 409.
     */
    @Transactional(readOnly = true)
    public ReviewResultDto answerExtra(String studentEmail, Long itemId, Long optionId) {
        User student = requireStudent(studentEmail);
        State state = stateOf(List.of(student.getId())).get(student.getId());
        if (!state.ahead().contains(itemId)) {
            throw new InvalidReviewException("Întrebarea nu e printre ale tale de recapitulat.");
        }
        QuizItem item = state.items().get(itemId);
        QuizOption chosen = optionRepository.findById(optionId)
                .filter(o -> o.getItem().getId().equals(itemId))
                .orElseThrow(() -> new InvalidReviewException("Varianta nu aparține acestei întrebări."));
        Card card = state.cards().get(itemId);
        Long correctOptionId = optionRepository.findByItemIdOrderByPosition(itemId).stream()
                .filter(QuizOption::isCorrect).map(QuizOption::getId).findFirst().orElse(null);
        EnChapterLinkDto lesson = chosen.isCorrect() ? null
                : enChapterLinks.resolve(itemRepository.findByQuizIdOrderByPosition(item.getQuiz().getId())).linkOf(item);
        return new ReviewResultDto(chosen.isCorrect(), correctOptionId, item.getSolution(), card.box(), card.box(),
                card.dueOn(), chosen.isCorrect() ? null : chosen.getMistake(), lesson, item.getVideoId());
    }

    // ---------------------------------------------------------------- parent and teacher

    /** One student's review status (the parent's view goes through ParentService, which checks the child is theirs). */
    @Transactional(readOnly = true)
    public ReviewStatusDto status(Long studentId) {
        State s = stateOf(List.of(studentId)).get(studentId);
        return new ReviewStatusDto(s.doneToday(), s.queue().size(), s.streak(), s.cards().size(), s.mastered(),
                s.lastReviewOn());
    }

    /** Every student of a class, alphabetical: who keeps up with their reviews. */
    @Transactional(readOnly = true)
    public List<StudentReviewStatusDto> forClass(Long schoolClassId) {
        List<User> students = enrollmentRepository.findBySchoolClassIdFetchStudent(schoolClassId).stream()
                .map(Enrollment::getStudent)
                .filter(s -> !s.isErased())
                .toList();
        if (students.isEmpty()) {
            return List.of();
        }
        Map<Long, State> states = stateOf(students.stream().map(User::getId).toList());
        return students.stream().map(student -> {
            State s = states.get(student.getId());
            return new StudentReviewStatusDto(student.getId(), student.getFullName(), s.doneToday(), s.queue().size(),
                    s.streak(), s.cards().size(), s.mastered(), s.lastReviewOn());
        }).toList();
    }

    // ---------------------------------------------------------------- the replay

    /**
     * One student's review state today. {@code queue} = item ids to review today, in order, within the limit;
     * {@code ahead} = every other card they may see, in the "Încă 5" order.
     */
    private record State(Map<Long, Card> cards, Map<Long, QuizItem> items, List<Long> queue, List<Long> ahead,
                         int doneToday, int streak, int mastered, LocalDate lastReviewOn, int sure, int sureCorrect) {
    }

    private Map<Long, State> stateOf(List<Long> studentIds) {
        LocalDate today = today();
        Map<Long, List<Event>> events = new HashMap<>(); // by question: its copies share one card
        Map<Long, Map<Long, Set<Long>>> copies = new HashMap<>(); // student → question → the copies they answered
        Map<Long, QuizItem> items = new HashMap<>();
        Map<Long, List<LocalDate>> reviewDays = new HashMap<>();
        // Calibration: per student, how many review answers were tapped "Știu sigur" and how many of those were right.
        Map<Long, int[]> sure = new HashMap<>();
        studentIds.forEach(id -> {
            sure.put(id, new int[2]);
            events.put(id, new ArrayList<>());
            copies.put(id, new HashMap<>());
            reviewDays.put(id, new ArrayList<>());
        });

        // 1. Multiple-choice answers from practices (any state) and handed-in tests.
        List<QuizAttempt> allAttempts = attemptRepository.findByStudentIdsFetchQuiz(studentIds);
        // A test the student may still hand in again keeps its key: its grile wait in the queue for the last attempt.
        Map<Long, Set<Long>> keyHidden = answerKeys.hiddenQuizzes(allAttempts);
        List<QuizAttempt> attempts = allAttempts.stream()
                .filter(a -> a.getMode() == AttemptMode.PRACTICE || a.getStatus() != QuizAttemptStatus.IN_PROGRESS)
                .toList();
        if (!attempts.isEmpty()) {
            Map<Long, QuizItem> quizItems = itemRepository
                    .findByQuizIdIn(attempts.stream().map(a -> a.getQuiz().getId()).collect(Collectors.toSet())).stream()
                    .filter(i -> i.getType() == QuizItemType.SINGLE_CHOICE)
                    .collect(Collectors.toMap(QuizItem::getId, Function.identity()));
            items.putAll(quizItems);
            Map<Long, QuizAttempt> byId = attempts.stream().collect(Collectors.toMap(QuizAttempt::getId, Function.identity()));
            for (ItemResponse r : responseRepository.findByAttemptIdIn(byId.keySet())) {
                QuizAttempt attempt = byId.get(r.getAttempt().getId());
                QuizItem item = quizItems.get(r.getItem().getId());
                if (item == null || r.getSelectedOption() == null || r.getCorrect() == null) {
                    continue; // an open item, a hint-only row, or a test answer not marked yet
                }
                Instant at = attempt.getMode() == AttemptMode.TEST && attempt.getSubmittedAt() != null
                        ? attempt.getSubmittedAt() : attempt.getStartedAt();
                Long studentId = attempt.getStudent().getId();
                events.get(studentId).add(new Event(item.questionId(), r.getCorrect(), at));
                copies.get(studentId).computeIfAbsent(item.questionId(), q -> new HashSet<>()).add(item.getId());
            }
        }

        // 2. The reviews themselves.
        for (ReviewAnswer answer : reviewAnswerRepository.findByStudentIdIn(studentIds)) {
            Long studentId = answer.getStudent().getId();
            QuizItem item = answer.getItem();
            items.putIfAbsent(item.getId(), item);
            events.get(studentId).add(new Event(item.questionId(), answer.isCorrect(), answer.getAnsweredAt(),
                    answer.getConfidence() == Confidence.GUESS));
            copies.get(studentId).computeIfAbsent(item.questionId(), q -> new HashSet<>()).add(item.getId());
            reviewDays.get(studentId).add(answer.getAnsweredAt().atZone(ZONE).toLocalDate());
            if (answer.getConfidence() == Confidence.SURE) {
                sure.get(studentId)[0]++;
                if (answer.isCorrect()) {
                    sure.get(studentId)[1]++;
                }
            }
        }

        Set<Long> unpublishedQuizzes = unpublishedQuizIds(items.values());
        Map<Long, State> states = new HashMap<>();
        for (Long studentId : studentIds) {
            Set<Long> hiddenQuizzes = keyHidden.getOrDefault(studentId, Set.of());
            Predicate<Long> shown = itemId -> {
                Long quizId = items.get(itemId).getQuiz().getId();
                return !unpublishedQuizzes.contains(quizId) && !hiddenQuizzes.contains(quizId);
            };
            Map<Long, Card> cards = new HashMap<>(); // under the latest copy the student may see
            LeitnerEngine.replay(events.get(studentId), ZONE).forEach((questionId, card) -> cards.put(
                    copies.get(studentId).get(questionId).stream()
                            .max(Comparator.comparing(shown::test).thenComparing(Comparator.naturalOrder())).orElseThrow(),
                    card));
            List<LocalDate> days = reviewDays.get(studentId);
            int doneToday = (int) days.stream().filter(today::equals).count();
            List<Map.Entry<Long, Card>> eligible = cards.entrySet().stream()
                    .filter(e -> shown.test(e.getKey())).toList();
            List<Long> due = eligible.stream()
                    .filter(e -> e.getValue().isDue(today))
                    .sorted(Comparator.comparing((Map.Entry<Long, Card> e) -> e.getValue().dueOn())
                            .thenComparing(e -> e.getValue().box())
                            .thenComparing(Map.Entry::getKey))
                    .limit(Math.max(0, DAILY_LIMIT - doneToday))
                    .map(Map.Entry::getKey)
                    .toList();
            // WHICH questions come today is decided above (the longest-waiting first); here only their order changes:
            // mixed, so two questions on the same thing do not follow each other when it can be avoided.
            List<Long> queue = Interleaving.spread(due, itemId -> topicOf(items.get(itemId)));
            Set<Long> inQueue = Set.copyOf(queue);
            // Due ones left over by the limit first, then the weakest (lowest box), then the soonest due.
            List<Long> ahead = eligible.stream()
                    .filter(e -> !inQueue.contains(e.getKey()))
                    .sorted(Comparator.comparing((Map.Entry<Long, Card> e) -> !e.getValue().isDue(today))
                            .thenComparing(e -> e.getValue().box())
                            .thenComparing(e -> e.getValue().dueOn())
                            .thenComparing(Map.Entry::getKey))
                    .map(Map.Entry::getKey)
                    .toList();
            int mastered = (int) cards.values().stream().filter(c -> c.box() == LeitnerEngine.LAST_BOX).count();
            LocalDate last = days.stream().max(LocalDate::compareTo).orElse(null);
            states.put(studentId, new State(cards, items, queue, ahead, doneToday, streak(days, today), mastered, last,
                    sure.get(studentId)[0], sure.get(studentId)[1]));
        }
        return states;
    }

    /** What two questions "on the same thing" share: the EN chapter the teacher picked, else the test they are from. */
    private static String topicOf(QuizItem item) {
        return item.getEnChapter() != null
                ? "chapter-" + item.getEnChapter().getId()
                : "quiz-" + item.getQuiz().getId();
    }

    private Set<Long> unpublishedQuizIds(java.util.Collection<QuizItem> items) {
        Set<Long> quizIds = items.stream().map(i -> i.getQuiz().getId()).collect(Collectors.toSet());
        if (quizIds.isEmpty()) {
            return Set.of();
        }
        return quizRepository.findAllById(quizIds).stream()
                .filter(q -> q.getStatus() != QuizStatus.PUBLISHED && !q.isExitTicket()) // a ticket never is, by design
                .map(q -> q.getId())
                .collect(Collectors.toSet());
    }

    /** Consecutive days with a review, counting back from today - or from yesterday while today is still open. */
    static int streak(List<LocalDate> reviewDays, LocalDate today) {
        TreeSet<LocalDate> days = new TreeSet<>(reviewDays);
        LocalDate day = days.contains(today) ? today : today.minusDays(1);
        int streak = 0;
        while (days.contains(day)) {
            streak++;
            day = day.minusDays(1);
        }
        return streak;
    }

    /** The streak with today's answer counted: STREAK_7 / STREAK_30, in the answer's transaction. */
    private void awardStreak(User student, State before) {
        LocalDate today = today();
        LocalDate last = before.lastReviewOn();
        int streak = today.equals(last) ? before.streak()
                : today.minusDays(1).equals(last) ? before.streak() + 1 : 1;
        if (badges == null) {
            return;
        }
        if (streak >= 7) {
            badges.award(student, BadgeCode.STREAK_7, null, "7 zile la rând cu recapitularea");
        }
        if (streak >= 30) {
            badges.award(student, BadgeCode.STREAK_30, null, "30 de zile la rând cu recapitularea");
        }
    }

    private LocalDate today() {
        return Instant.now(clock).atZone(ZONE).toLocalDate();
    }

    private User requireStudent(String email) {
        return userRepository.findByEmail(email)
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ContentNotFoundException("Nu există un elev cu acest cont."));
    }
}
