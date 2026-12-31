package ro.mathlms.quiz;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.audit.AuditText;
import ro.mathlms.content.RoCount;
import ro.mathlms.quiz.AdminAttemptDtos.AdminAttemptDetailDto;
import ro.mathlms.quiz.AdminAttemptDtos.AdminAttemptSummaryDto;
import ro.mathlms.quiz.AdminAttemptDtos.AdminItemReviewDto;

/**
 * The teacher's side of a handed-in paper: points per answer (or per requirement a), b)...), comments, finalising and
 * reopening the grade, and the grading lists and detail. Split from {@link QuizAttemptService}, which keeps the
 * student's side (taking a test, answers, results) and the pieces both use (max scores, allowances, cache drops).
 */
@Service
public class AttemptGradingService {

    private static final String NOT_HANDED_IN = "Elevul nu a predat încă lucrarea.";

    private final QuizAttemptRepository attemptRepository;
    private final QuizItemRepository itemRepository;
    private final QuizItemPartRepository partRepository;
    private final ItemResponseRepository responseRepository;
    private final AuditLog auditLog;
    private final QuizAttemptService attemptService;

    public AttemptGradingService(QuizAttemptRepository attemptRepository, QuizItemRepository itemRepository,
                                 QuizItemPartRepository partRepository, ItemResponseRepository responseRepository,
                                 AuditLog auditLog, QuizAttemptService attemptService) {
        this.attemptRepository = attemptRepository;
        this.itemRepository = itemRepository;
        this.partRepository = partRepository;
        this.responseRepository = responseRepository;
        this.auditLog = auditLog;
        this.attemptService = attemptService;
    }

    /**
     * The paper, with its row locked until the transaction ends: points, comments, finalising and reopening run one
     * after another. So a comment is never overwritten, and points sent while the paper is being finalised are refused
     * instead of being saved without counting in the grade.
     */
    private QuizAttempt lockPaper(Long attemptId) {
        return attemptRepository.findByIdForUpdate(attemptId)
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
    }

    /** Points are given and a grade is final only between handing the paper in and its grade. */
    static void requireWaitingForGrade(QuizAttempt attempt) {
        if (attempt.getStatus() == QuizAttemptStatus.IN_PROGRESS) {
            throw new InvalidQuizException(NOT_HANDED_IN);
        }
        if (attempt.getStatus() != QuizAttemptStatus.SUBMITTED) {
            throw new InvalidQuizException("Lucrarea are deja nota finală. Redeschide lucrarea ca să schimbi ceva.");
        }
    }

    /** Profesorul acordă punctaj manual pentru un subiect OPEN. */
    @Transactional
    public void gradeOpenResponse(Long attemptId, Long itemId, int points, String comment) {
        QuizAttempt attempt = lockPaper(attemptId);
        requireWaitingForGrade(attempt);

        QuizItem item = itemRepository.findById(itemId)
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        if (item.getType() != QuizItemType.OPEN) {
            throw new InvalidQuizException("Întrebarea se corectează automat: punctele ei nu se dau de mână.");
        }
        if (!item.getQuiz().getId().equals(attempt.getQuiz().getId())) {
            throw InvalidQuizException.notInThisTest();
        }
        if (points > item.getPoints()) {
            throw new InvalidQuizException("Punctajul maxim la această întrebare este " + item.getPoints() + ".");
        }
        if (!partRepository.findByItemIdOrderByPosition(itemId).isEmpty()) {
            throw new InvalidQuizException("Întrebarea are cerințe a), b): punctajul se dă pe fiecare cerință.");
        }

        // Dacă elevul nu a răspuns nimic, creăm un răspuns gol ca să reținem punctajul (ex: 0)
        ItemResponse response = responseRepository.findByAttemptIdAndItemId(attemptId, itemId)
                .orElseGet(() -> new ItemResponse(attempt, item));

        Integer pointsBefore = response.getAwardedPoints();
        String commentBefore = response.getTeacherComment();
        response.gradeManual(points, comment);
        responseRepository.save(response);

        String commentChange = commentChange(commentBefore, response.getTeacherComment());
        if (Objects.equals(pointsBefore, points) && commentChange == null) {
            return; // saved again unchanged ("Finalizează" re-sends every score): nothing new to journal
        }
        String score = pointsBefore == null || pointsBefore == points
                ? points + " p" : pointsBefore + " → " + points + " p";
        String number = QuestionNumbers.of(item, itemRepository.findByQuizIdOrderByPosition(item.getQuiz().getId()));
        auditLog.record(AuditEvent.of(AuditAction.ANSWER_GRADED, attemptId,
                        AuditText.question(attempt.getQuiz().getTitle(), number))
                .about(attempt.getStudent())
                .details(score + " din " + item.getPoints() + (commentChange == null ? "" : ", " + commentChange)));
    }

    /**
     * Grades a problem with requirements a), b)... one requirement at a time (some may still be missing: a null takes a
     * requirement's points away). The answer's points are the sum once every requirement has some.
     */
    @Transactional
    public void gradeOpenResponseParts(Long attemptId, Long itemId, Map<Long, Integer> partPoints, String comment) {
        QuizAttempt attempt = lockPaper(attemptId);
        requireWaitingForGrade(attempt);
        QuizItem item = itemRepository.findById(itemId)
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        if (item.getType() != QuizItemType.OPEN || !item.getQuiz().getId().equals(attempt.getQuiz().getId())) {
            throw InvalidQuizException.notInThisTest();
        }
        List<QuizItemPart> parts = partRepository.findByItemIdOrderByPosition(itemId);
        if (parts.isEmpty()) {
            throw new InvalidQuizException("Această întrebare nu are cerințe a), b): dă un singur punctaj.");
        }
        for (Map.Entry<Long, Integer> grade : partPoints.entrySet()) {
            QuizItemPart part = parts.stream().filter(p -> p.getId().equals(grade.getKey())).findFirst()
                    .orElseThrow(() -> new InvalidQuizException("Cerința nu ține de această întrebare."));
            if (grade.getValue() != null && grade.getValue() > part.getPoints()) {
                throw new InvalidQuizException("La cerința " + part.label() + ") se pot da cel mult "
                        + RoCount.of(part.getPoints(), "punct", "puncte") + ".");
            }
        }
        ItemResponse response = responseRepository.findByAttemptIdAndItemId(attemptId, itemId)
                .orElseGet(() -> new ItemResponse(attempt, item));
        Map<Long, Integer> before = new java.util.HashMap<>(response.getPartPoints());
        String commentBefore = response.getTeacherComment();
        response.gradeParts(parts, partPoints, comment);
        responseRepository.save(response);

        String commentChange = commentChange(commentBefore, response.getTeacherComment());
        if (before.equals(response.getPartPoints()) && commentChange == null) {
            return; // saved again unchanged (autosave): nothing new to journal
        }
        String perPart = parts.stream()
                .filter(p -> response.getPartPoints().containsKey(p.getId()))
                .map(p -> p.label() + ") " + response.getPartPoints().get(p.getId()) + "/" + p.getPoints())
                .collect(Collectors.joining(", "));
        String number = QuestionNumbers.of(item, itemRepository.findByQuizIdOrderByPosition(item.getQuiz().getId()));
        auditLog.record(AuditEvent.of(AuditAction.ANSWER_GRADED, attemptId,
                        AuditText.question(attempt.getQuiz().getTitle(), number))
                .about(attempt.getStudent())
                .details((perPart.isEmpty() ? "fără punctaj" : perPart) + " p"
                        + (response.getAwardedPoints() == null ? "" : " = " + response.getAwardedPoints() + " din " + item.getPoints())
                        + (commentChange == null ? "" : ", " + commentChange)));
    }

    /**
     * What the teacher wrote on one photo of an answer, as the whole set of lines (none = wiped). The journal gets a row
     * when something first appears on a page and when it is wiped; the lines in between are one act of writing.
     */
    @Transactional
    public void annotatePhoto(Long attemptId, Long itemId, Long photoId, List<PhotoInk.Line> lines) {
        QuizAttempt attempt = lockPaper(attemptId);
        requireWaitingForGrade(attempt);
        ItemResponse response = responseRepository.findByAttemptIdAndItemId(attemptId, itemId)
                .orElseThrow(() -> new QuizNotFoundException("ResponsePhoto", photoId));
        int page = response.photoIds().indexOf(photoId);
        if (page < 0) {
            throw new QuizNotFoundException("ResponsePhoto", photoId);
        }
        ResponsePhoto photo = response.getPhotos().get(page);
        String json = PhotoInk.toJson(lines);
        boolean had = photo.getTeacherInk() != null;
        photo.annotate(json);
        if (had == (json != null)) {
            return;
        }
        QuizItem item = response.getItem();
        String number = QuestionNumbers.of(item, itemRepository.findByQuizIdOrderByPosition(item.getQuiz().getId()));
        auditLog.record(AuditEvent.of(AuditAction.ANSWER_GRADED, attemptId,
                        AuditText.question(attempt.getQuiz().getTitle(), number))
                .about(attempt.getStudent())
                .details((had ? "șters ce era scris pe poză, pagina " : "scris pe poză, pagina ") + (page + 1)));
    }

    /** "comentariu adăugat / modificat / șters", or null when the comment stayed the same. */
    private static String commentChange(String before, String after) {
        if (Objects.equals(before, after)) {
            return null;
        }
        return "comentariu " + (after == null ? "șters" : before == null ? "adăugat" : "modificat");
    }

    /**
     * The teacher's comment on a whole paper - while grading it, or later on one that is already graded (an
     * all-grilă test is graded the moment it is handed in). Not before it is handed in, never on a practice.
     */
    @Transactional
    public void commentOnAttempt(Long attemptId, String comment) {
        QuizAttempt attempt = lockPaper(attemptId);
        if (attempt.getMode() != AttemptMode.TEST || attempt.getStatus() == QuizAttemptStatus.IN_PROGRESS) {
            throw new InvalidQuizException("Poți comenta doar o lucrare predată");
        }
        String before = attempt.getTeacherComment();
        attempt.commentOverall(comment);
        attemptRepository.save(attempt);
        String change = commentChange(before, attempt.getTeacherComment());
        if (change != null) {
            auditLog.record(AuditEvent.of(AuditAction.PAPER_COMMENTED, attemptId, attempt.getQuiz().getTitle())
                    .about(attempt.getStudent()).details(change));
        }
    }

    /**
     * Profesorul închide corectura, validând că toate subiectele OPEN au fost notate. A second "Finalizează" for the
     * same paper (double click, Enter again) waits for this one (see {@link #lockPaper}) and is then refused as already
     * graded, instead of announcing the grade twice (audit 2026-12-09 M2).
     */
    @Transactional
    public void finalizeGrading(Long attemptId) {
        QuizAttempt attempt = lockPaper(attemptId);
        requireWaitingForGrade(attempt);

        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId());
        Map<Long, ItemResponse> responses = responseRepository.findByAttemptId(attemptId).stream()
                .collect(Collectors.toMap(r -> r.getItem().getId(), Function.identity()));

        int totalScore = 0;
        int maxScore = 0;
        for (QuizItem item : items) {
            maxScore += item.getPoints();
            ItemResponse response = responses.get(item.getId());

            if (item.getType() == QuizItemType.OPEN) {
                if (response == null || response.getAwardedPoints() == null) {
                    throw new InvalidQuizException(
                            "Întrebarea " + QuestionNumbers.of(item, items) + " nu a fost corectată încă.");
                }
            }

            if (response != null && response.getAwardedPoints() != null) {
                totalScore += response.getAwardedPoints();
            }
        }

        attempt.markGraded(totalScore);
        attemptRepository.save(attempt);
        attemptService.evictGradingCaches(attempt);
        auditLog.record(AuditEvent.of(AuditAction.PAPER_GRADED, attemptId, attempt.getQuiz().getTitle())
                .about(attempt.getStudent()).details(totalScore + " p din " + maxScore));
    }

    /**
     * Takes a final grade back so it can be corrected: the paper returns to the queue with its points, the student sees
     * it as waiting, and finalising it again gives the corrected grade. A test of grile only has nothing to correct,
     * the server marked it. An email already queued for the old grade is skipped, the paper no longer being graded.
     */
    @Transactional
    public void reopenGrading(Long attemptId) {
        QuizAttempt attempt = lockPaper(attemptId);
        if (attempt.getMode() != AttemptMode.TEST || attempt.getStatus() != QuizAttemptStatus.GRADED) {
            throw new InvalidQuizException("Se poate redeschide doar o lucrare notată.");
        }
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId());
        if (items.stream().noneMatch(item -> item.getType() == QuizItemType.OPEN)) {
            throw new InvalidQuizException("Testul are doar grile, corectate automat: nu e nimic de corectat.");
        }
        int maxScore = items.stream().mapToInt(QuizItem::getPoints).sum();
        String takenBack = attempt.getScore() + " p din " + maxScore;
        attempt.reopenGrading();
        attemptRepository.save(attempt);
        attemptService.dropGradeCaches(attempt);
        auditLog.record(AuditEvent.of(AuditAction.PAPER_REOPENED, attemptId, attempt.getQuiz().getTitle())
                .about(attempt.getStudent()).details("nota retrasă: " + takenBack));
    }

    /** The most graded papers one page holds (the browser asks for the next one with "Mai vechi"). */
    public static final int GRADED_PAGE = 50;

    /** One page of graded papers, newest first; {@code teacherId} null = every test. See {@code findGradedPage}. */
    @Transactional(readOnly = true)
    public List<AdminAttemptSummaryDto> listGradedPage(Long teacherId, Long beforeId, int limit) {
        int size = Math.clamp(limit, 1, 200);
        List<QuizAttempt> attempts = attemptRepository.findGradedPage(teacherId, beforeId,
                Limit.of(size));
        Map<Long, Integer> maxScores = attemptService.maxScores(attempts);
        return attempts.stream()
                .map(a -> AdminAttemptSummaryDto.from(a, maxScores.getOrDefault(a.getQuiz().getId(), 0)))
                .toList();
    }

    /** The teacher's grading queue (Q10): attempts in one status, oldest submission first. */
    @Transactional(readOnly = true)
    public List<AdminAttemptSummaryDto> listForGrading(QuizAttemptStatus status) {
        List<QuizAttempt> attempts = attemptRepository.findByStatusForGrading(status);
        Map<Long, Integer> maxScores = attemptService.maxScores(attempts);
        return attempts.stream()
                .map(a -> AdminAttemptSummaryDto.from(a, maxScores.getOrDefault(a.getQuiz().getId(), 0)))
                .toList();
    }

    /**
     * One submitted attempt as the teacher reviews it: every item with the student's answer, the
     * correct option, the barem and the points so far. An in-progress attempt is not reviewable yet.
     */
    @Transactional(readOnly = true)
    public AdminAttemptDetailDto getAttemptForGrading(Long attemptId) {
        QuizAttempt attempt = attemptRepository.findById(attemptId)
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
        if (attempt.getStatus() == QuizAttemptStatus.IN_PROGRESS) {
            throw new InvalidQuizException(NOT_HANDED_IN);
        }

        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId());
        Map<Long, ItemResponse> byItem = responseRepository.findByAttemptId(attemptId).stream()
                .collect(Collectors.toMap(r -> r.getItem().getId(), Function.identity()));

        Map<Long, List<QuizItemPart>> partsByItem = attemptService.partsOf(items);
        Map<Long, List<QuizOption>> optionsByItem = attemptService.optionsOf(items);
        // Students waiting for „De ce am greșit?", per option: the teacher answers from the paper they are marking.
        Map<Long, Integer> waiting = attemptService.waitingExplanations(attempt.getQuiz().getId());
        int maxScore = 0;
        List<AdminItemReviewDto> reviews = new ArrayList<>();
        for (QuizItem item : items) {
            maxScore += item.getPoints();
            ItemResponse response = byItem.get(item.getId());
            String selectedText = null;
            String correctText = null;
            String selectedLetter = null;
            String correctLetter = null;
            QuizOption wrongChoice = null;
            if (item.getType() == QuizItemType.SINGLE_CHOICE) {
                List<QuizOption> options = optionsByItem.getOrDefault(item.getId(), List.of());
                if (attempt.isOnPaper()) { // 7.3: the letters as printed on this student's variant
                    options = AttemptOrder.options(attempt, item.getId(), options);
                }
                QuizOption correctOption = options.stream().filter(QuizOption::isCorrect).findFirst().orElse(null);
                if (correctOption != null) {
                    correctText = correctOption.getText();
                    correctLetter = QuizAttemptService.letterOf(options, correctOption);
                }
                if (response != null && response.getSelectedOption() != null) {
                    selectedText = response.getSelectedOption().getText();
                    selectedLetter = QuizAttemptService.letterOf(options, response.getSelectedOption());
                    if (!response.getSelectedOption().isCorrect()) {
                        wrongChoice = response.getSelectedOption();
                    }
                }
            } else if (item.getType() == QuizItemType.NUMERIC) {
                correctText = item.getNumericAnswer();
                selectedText = response == null ? null : response.getNumericAnswer();
            }
            reviews.add(new AdminItemReviewDto(
                    item.getId(), item.getPosition(), item.getType(), item.getStatement(), item.getPoints(),
                    item.getSolution(), selectedText, correctText,
                    response == null ? null : response.getCorrect(),
                    response == null ? null : response.getAwardedPoints(),
                    response != null && response.hasPhotos(),
                    response == null ? null : response.getTeacherComment(),
                    item.getSection(),
                    item.getImageKey(),
                    response == null ? List.of() : response.photoIds(),
                    response == null ? Map.of() : response.photoInk(),
                    PartDtos.GradedPartDto.of(partsByItem.getOrDefault(item.getId(), List.of()), response),
                    selectedLetter, correctLetter,
                    wrongChoice == null ? null : wrongChoice.getId(),
                    wrongChoice == null ? null : wrongChoice.getMistake(),
                    wrongChoice == null ? null : attemptService.mistakeLesson(response),
                    wrongChoice == null ? 0 : waiting.getOrDefault(wrongChoice.getId(), 0),
                    wrongChoice == null ? null : wrongChoice.getMisconceptionId(),
                    response != null && response.getTeacherAudioKey() != null,
                    response == null ? null : response.getCorrectedPoints()));
        }
        // Where the student stands against the limit: the grading page offers "+1 încercare" from here.
        AttemptAllowance allowance = attemptService.allowanceFor(attempt.getQuiz(), attempt.getStudent());
        return new AdminAttemptDetailDto(attempt.getId(), attempt.getQuiz().getTitle(),
                attempt.getStudent().getFullName(), attempt.getStatus(), attempt.getSubmittedAt(),
                attempt.getScore(), maxScore, reviews, attempt.getTeacherComment(),
                allowance.maxAttempts(), allowance.used(),
                QuizAttemptService.focusTracked(attempt) ? attempt.getFocusLostCount() : null, attempt.getPaperVariant(),
                ItemResponse.correctedScore(attempt.getScore(), byItem.values()));
    }
}
