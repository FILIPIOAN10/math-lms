package ro.mathlms.dailyproblem;

import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.dailyproblem.DailyProblemDtos.DailyProblemDto;
import ro.mathlms.dailyproblem.DailyProblemDtos.ProblemDto;
import ro.mathlms.dailyproblem.DailyProblemDtos.ProblemPartDto;
import ro.mathlms.dailyproblem.DailyProblemLog.Given;
import ro.mathlms.dailyproblem.DailyProblemPool.Candidate;
import ro.mathlms.enchapter.EnChapterLinkDto;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.enchapter.EnChapterService;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.mastery.EnMasteryService.ChapterToWorkOn;
import ro.mathlms.mistakes.MistakeDtos.SelfGrade;
import ro.mathlms.mistakes.MistakeNotebookService;
import ro.mathlms.mistakes.MistakeSource;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemHint;
import ro.mathlms.quiz.QuizItemHintRepository;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.recap.RecapExercise;
import ro.mathlms.recap.RecapExerciseRepository;
import ro.mathlms.recap.RecapPart;
import ro.mathlms.recap.RecapService;
import ro.mathlms.review.ReviewService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

/**
 * „Problema zilei”: the daily review asks only grile, so it ends with one problem with a full solution, as in SUBIECTUL
 * al III-lea. The student solves it on paper, opens the barem and ticks the steps they have.
 * <ul>
 *   <li>At most one a day, from the chapters they have worked on, the weak ones first and in turn
 *       ({@link DailyProblemPicker}); where the problems come from: {@link DailyProblemPool}.</li>
 *   <li>It stays theirs until they say how it went, over days if need be. Finished = never again; not finished = it comes
 *       back after a week.</li>
 *   <li>What they say about it is theirs alone: it enters no grade, no chapter level and no class map. A question of a test
 *       moves in their mistakes notebook, as after any practice.</li>
 * </ul>
 */
@Service
public class DailyProblemService {

    private final UserRepository userRepository;
    private final DailyProblemLog log;
    private final DailyProblemPool pool;
    private final EnMasteryService mastery;
    private final MistakeNotebookService mistakes;
    private final EnChapterRepository chapterRepository;
    private final EnChapterService chapterService;
    private final QuizItemRepository itemRepository;
    private final QuizItemPartRepository partRepository;
    private final QuizItemHintRepository hintRepository;
    private final RecapExerciseRepository recapRepository;
    private final RecapService recapService;
    private final Clock clock;

    DailyProblemService(UserRepository userRepository, DailyProblemLog log, DailyProblemPool pool, EnMasteryService mastery,
                        MistakeNotebookService mistakes, EnChapterRepository chapterRepository,
                        EnChapterService chapterService, QuizItemRepository itemRepository,
                        QuizItemPartRepository partRepository, QuizItemHintRepository hintRepository,
                        RecapExerciseRepository recapRepository, RecapService recapService, Clock clock) {
        this.userRepository = userRepository;
        this.log = log;
        this.pool = pool;
        this.mastery = mastery;
        this.mistakes = mistakes;
        this.chapterRepository = chapterRepository;
        this.chapterService = chapterService;
        this.itemRepository = itemRepository;
        this.partRepository = partRepository;
        this.hintRepository = hintRepository;
        this.recapRepository = recapRepository;
        this.recapService = recapService;
        this.clock = clock;
    }

    /** Today's problem; the first time it is asked for, it is chosen and kept, so a second look shows the same one. */
    @Transactional
    public DailyProblemDto today(String studentEmail) {
        User student = requireStudent(studentEmail);
        Instant now = clock.instant();
        List<Given> given = log.of(student.getId());
        List<Given> finished = given.stream().filter(g -> g.result() != null).toList();
        if (finished.stream().anyMatch(g -> day(g.answeredAt()).equals(day(now)))) {
            return new DailyProblemDto(true, null);
        }
        Given open = given.stream().filter(g -> g.result() == null).findFirst().orElse(null);
        if (open != null) {
            if (pool.stillOffered(student, open)) {
                return new DailyProblemDto(false, dto(open));
            }
            log.takeBack(open.id());
        }
        Candidate next = next(student, finished, now);
        if (next == null) {
            return new DailyProblemDto(false, null);
        }
        log.give(student.getId(), next, now);
        return new DailyProblemDto(false, dto(log.open(student.getId()).orElseThrow()));
    }

    private Candidate next(User student, List<Given> finished, Instant now) {
        List<ChapterToWorkOn> workOrder = mastery.workOrder(student);
        if (workOrder.isEmpty()) {
            return null;
        }
        Map<Long, Instant> lastGiven = new HashMap<>();
        finished.forEach(g -> lastGiven.put(g.chapterId(), g.givenAt())); // oldest first
        Map<Long, Long> chapters = chapterService.chapterOfEachPage();
        return DailyProblemPicker.pick(workOrder, lastGiven, pool.candidates(student, finished, now),
                page -> chapters.getOrDefault(page, page)).orElse(null);
    }

    /**
     * How it went, in the student's own words. The same answer sent twice (a double tap, a reply lost on the way) is
     * fine; a different one is refused.
     */
    @Transactional
    public void finish(String studentEmail, Long id, SelfGrade result) {
        User student = requireStudent(studentEmail);
        userRepository.lockById(student.getId()); // the second of two taps waits here, then finds the problem finished
        Given given = requireOwn(student, id);
        if (given.result() == result) {
            return;
        }
        if (given.result() != null) {
            throw new DailyProblemException("Ai spus deja cum ți-a ieșit problema de azi.");
        }
        log.finish(id, result, clock.instant());
        if (given.itemId() == null) {
            return; // the notebook holds only questions of tests; the collection's come back from here
        }
        if (result == SelfGrade.CORRECT) {
            mistakes.recordCorrect(student.getId(), given.itemId());
        } else {
            mistakes.recordWrong(student.getId(), given.itemId(), MistakeSource.PRACTICE, null);
        }
    }

    /** The drawing of an exercise of the collection, for the student who has it as their problem. */
    @Transactional(readOnly = true)
    public Resource image(String studentEmail, Long id) {
        Given given = requireOwn(requireStudent(studentEmail), id);
        if (given.exerciseId() == null) {
            throw new ContentNotFoundException("Problema nu are desen aici.");
        }
        return recapService.image(given.exerciseId());
    }

    private ProblemDto dto(Given given) {
        EnChapterLinkDto chapter = chapterRepository.findById(given.chapterId())
                .map(c -> EnChapterLinkDto.of(c, chapterService.readyIds().contains(c.getId()))).orElse(null);
        if (given.itemId() != null) {
            QuizItem item = itemRepository.findById(given.itemId()).orElseThrow();
            List<QuizItemPart> parts = partRepository.findByItemIdOrderByPosition(item.getId());
            return new ProblemDto(given.id(), item.getId(), given.again(), chapter, item.getStatement(), item.getImageKey(),
                    parts.isEmpty() ? item.getPoints() : null, item.getSolution(),
                    parts.stream().map(p -> new ProblemPartDto(p.label(), p.getPoints(), p.getStatement(), p.getSolution()))
                            .toList(),
                    hintRepository.findByItemIdOrderByPosition(item.getId()).stream().map(QuizItemHint::getText).toList(),
                    item.getVideoId());
        }
        RecapExercise exercise = recapRepository.findById(given.exerciseId()).orElseThrow();
        List<RecapPart> parts = exercise.getParts();
        return new ProblemDto(given.id(), null, given.again(), chapter, exercise.getStatement(), exercise.getImageKey(), null,
                exercise.barem(), IntStream.range(0, parts.size())
                .mapToObj(i -> new ProblemPartDto(RecapPart.label(i), null, parts.get(i).getStatement(), parts.get(i).barem()))
                .toList(), List.of(), null);
    }

    private Given requireOwn(User student, Long id) {
        return log.find(id).filter(g -> g.studentId().equals(student.getId()))
                .orElseThrow(() -> new ContentNotFoundException("Problema nu există."));
    }

    private static LocalDate day(Instant at) {
        return at.atZone(ReviewService.ZONE).toLocalDate();
    }

    private User requireStudent(String email) {
        return userRepository.findByEmail(email)
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ContentNotFoundException("Nu există un elev cu acest cont."));
    }
}
