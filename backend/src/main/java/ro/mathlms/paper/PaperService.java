package ro.mathlms.paper;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.paper.PaperDtos.ChoiceDto;
import ro.mathlms.paper.PaperDtos.ChoiceOptionDto;
import ro.mathlms.paper.PaperDtos.PaperAttemptDto;
import ro.mathlms.paper.PaperDtos.PrintCreatedDto;
import ro.mathlms.paper.PaperDtos.PrintDto;
import ro.mathlms.paper.PaperDtos.RosterRowDto;
import ro.mathlms.paper.PaperDtos.VariantDto;
import ro.mathlms.paper.PaperDtos.VariantItemDto;
import ro.mathlms.paper.PaperDtos.VariantOptionDto;
import ro.mathlms.paper.PaperDtos.VariantPartDto;
import ro.mathlms.quiz.InvalidQuizException;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizNotFoundException;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.StudentQuizDtos.AnswerFeedbackDto;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultDto;
import ro.mathlms.quiz.StudentQuizDtos.PhotosDto;
import ro.mathlms.quiz.StudentQuizDtos.StudentItemDto;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 7.3 Tipărire test pentru hârtie: a printing (variants + seed + QR token) of a test for a class, each variant with its
 * own barem, and the paper attempt behind a sheet — opened by the student from the QR code (only a student of the
 * printing's class) or by the teacher scanning the class's sheets. Photos, ticked grile and handing in go through the
 * ordinary attempt code, so a paper waits in the grading queue like any other. Access checks on the teacher's side
 * happen in the controller ({@code TeacherScope}); every miss here is a 404 too.
 */
@Service
public class PaperService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final PaperPrintRepository prints;
    private final QuizRepository quizzes;
    private final QuizItemRepository items;
    private final QuizOptionRepository options;
    private final QuizItemPartRepository parts;
    private final QuizAttemptRepository attempts;
    private final ItemResponseRepository responses;
    private final SchoolClassRepository classes;
    private final EnrollmentRepository enrollments;
    private final UserRepository users;
    private final QuizAttemptService attemptService;
    private final AuditLog auditLog;
    private final Clock clock;
    private final Duration uploadWindow;

    public PaperService(PaperPrintRepository prints, QuizRepository quizzes, QuizItemRepository items,
                        QuizOptionRepository options, QuizItemPartRepository parts, QuizAttemptRepository attempts,
                        ItemResponseRepository responses, SchoolClassRepository classes,
                        EnrollmentRepository enrollments, UserRepository users, QuizAttemptService attemptService,
                        AuditLog auditLog, Clock clock, @Value("${app.paper.upload-hours:24}") long uploadHours) {
        this.prints = prints;
        this.quizzes = quizzes;
        this.items = items;
        this.options = options;
        this.parts = parts;
        this.attempts = attempts;
        this.responses = responses;
        this.classes = classes;
        this.enrollments = enrollments;
        this.users = users;
        this.attemptService = attemptService;
        this.auditLog = auditLog;
        this.clock = clock;
        this.uploadWindow = Duration.ofHours(uploadHours);
    }

    // --- the teacher ---

    @Transactional
    public PrintCreatedDto create(Long quizId, Long classId, int variants, Long teacherId) {
        if (variants != 1 && variants != 2 && variants != 4) {
            throw new InvalidQuizException("Alege 1, 2 sau 4 variante.");
        }
        Quiz quiz = quizzes.findById(quizId).orElseThrow(() -> new QuizNotFoundException("Quiz", quizId));
        SchoolClass schoolClass = classes.findById(classId).orElseThrow(() -> new QuizNotFoundException("SchoolClass", classId));
        if (items.findByQuizIdOrderByPosition(quizId).isEmpty()) {
            throw new InvalidQuizException("Testul nu are întrebări de tipărit.");
        }
        byte[] bytes = new byte[16];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        PaperPrint print = prints.save(new PaperPrint(quiz.getId(), teacherId, schoolClass.getId(), variants,
                RANDOM.nextLong(), token, Instant.now(clock)));
        auditLog.record(AuditEvent.of(AuditAction.PAPER_PRINTED, print.getId(), quiz.getTitle())
                .details(variants + (variants == 1 ? " variantă" : " variante")));
        return new PrintCreatedDto(print.getId(), token, variants, PaperVariants.letters(variants));
    }

    /** The quiz a printing belongs to: what the controller checks the teacher's access against. */
    @Transactional(readOnly = true)
    public Long quizOf(Long printId) {
        return requirePrint(printId).getQuizId();
    }

    /** The class a printing was made for (null once the class is gone): its roster is that class's. */
    @Transactional(readOnly = true)
    public Long classOf(Long printId) {
        return requirePrint(printId).getSchoolClassId();
    }

    /** The test of a paper attempt (a non-paper attempt is a 404 here: the teacher only scans sheets). */
    @Transactional(readOnly = true)
    public Long quizOfPaperAttempt(Long attemptId) {
        return requirePaperAttempt(attemptId).getQuiz().getId();
    }

    @Transactional(readOnly = true)
    public PrintDto print(Long printId) {
        PaperPrint print = requirePrint(printId);
        Quiz quiz = quizzes.findById(print.getQuizId()).orElseThrow(() -> new QuizNotFoundException("Quiz", printId));
        Map<Long, QuizAttempt> byStudent = attempts.findByPaperPrintId(printId).stream()
                .collect(Collectors.toMap(a -> a.getStudent().getId(), Function.identity(), (a, b) -> a));
        List<RosterRowDto> roster = new ArrayList<>();
        String className = null;
        if (print.getSchoolClassId() != null) {
            className = classes.findById(print.getSchoolClassId()).map(SchoolClass::getName).orElse(null);
            for (Enrollment enrollment : enrollments.findBySchoolClassIdFetchStudent(print.getSchoolClassId())) {
                User student = enrollment.getStudent();
                QuizAttempt attempt = byStudent.get(student.getId());
                roster.add(new RosterRowDto(student.getId(), student.getFullName(),
                        attempt == null ? null : attempt.getId(), attempt == null ? null : attempt.getPaperVariant(),
                        attempt == null ? null : attempt.getStatus(), attempt == null ? 0 : pages(attempt)));
            }
            roster.sort(Comparator.comparing(RosterRowDto::name, String.CASE_INSENSITIVE_ORDER));
        }
        return new PrintDto(print.getId(), quiz.getId(), quiz.getTitle(), print.getSchoolClassId(), className,
                print.getVariants(), PaperVariants.letters(print.getVariants()), print.getToken(), print.getCreatedAt(),
                roster);
    }

    /** One variant for the print page: the questions in its order with letters, and its barem. */
    @Transactional(readOnly = true)
    public VariantDto variant(Long printId, String letter) {
        PaperPrint print = requirePrint(printId);
        char l = requireLetter(letter, print);
        Quiz quiz = quizzes.findById(print.getQuizId()).orElseThrow(() -> new QuizNotFoundException("Quiz", printId));
        List<QuizItem> quizItems = items.findByQuizIdOrderByPosition(quiz.getId());
        List<Long> ids = quizItems.stream().map(QuizItem::getId).toList();
        Map<Long, List<QuizOption>> optionsOf = options.findByItemIdInOrderByItemIdAscPositionAsc(ids).stream()
                .collect(Collectors.groupingBy(o -> o.getItem().getId()));
        Map<Long, List<QuizItemPart>> partsOf = parts.findByItemIdInOrderByItemIdAscPositionAsc(ids).stream()
                .collect(Collectors.groupingBy(p -> p.getItem().getId()));
        List<VariantItemDto> result = new ArrayList<>();
        int number = 1;
        int maxScore = 0;
        for (QuizItem item : PaperVariants.items(quizItems, QuizItem::getSection, print.getSeed(), l, print.getVariants())) {
            List<QuizOption> ordered = PaperVariants.options(optionsOf.getOrDefault(item.getId(), List.of()),
                    print.getSeed(), l, print.getVariants(), item.getId());
            List<VariantOptionDto> letters = new ArrayList<>();
            String correct = null;
            for (int i = 0; i < ordered.size(); i++) {
                QuizOption option = ordered.get(i);
                letters.add(new VariantOptionDto(PaperVariants.letter(i), option.getText(), option.isCorrect()));
                if (option.isCorrect() && correct == null) {
                    correct = PaperVariants.letter(i);
                }
            }
            List<VariantPartDto> partDtos = partsOf.getOrDefault(item.getId(), List.of()).stream()
                    .map(p -> new VariantPartDto(p.label(), p.getStatement(), p.getPoints(), p.getSolution()))
                    .toList();
            result.add(new VariantItemDto(item.getId(), number++, item.getType(), item.getSection(),
                    item.getStatement(), item.getPoints(), item.getImageKey(), letters, partDtos,
                    item.getType() == QuizItemType.SINGLE_CHOICE ? correct : null,
                    item.getType() == QuizItemType.NUMERIC ? item.getNumericAnswer() : null, item.getSolution()));
            maxScore += item.getPoints();
        }
        String className = print.getSchoolClassId() == null ? null
                : classes.findById(print.getSchoolClassId()).map(SchoolClass::getName).orElse(null);
        return new VariantDto(print.getId(), quiz.getId(), quiz.getTitle(), className, String.valueOf(l),
                print.getVariants(), print.getToken(), maxScore, result);
    }

    /** The teacher scans a sheet in for a student of the printing's class: opens (or reopens) their paper attempt. */
    @Transactional
    public PaperAttemptDto scanFor(Long printId, Long studentId, String letter) {
        PaperPrint print = requirePrint(printId);
        requireLetter(letter, print);
        User student = users.findById(studentId).orElseThrow(() -> new QuizNotFoundException("User", studentId));
        requireInClass(print, student);
        QuizAttempt attempt = open(print, student, letter);
        auditLog.record(AuditEvent.of(AuditAction.PAPER_SCANNED, attempt.getId(), attempt.getQuiz().getTitle())
                .details("Varianta " + attempt.getPaperVariant()).about(student));
        return view(attempt);
    }

    /** A page of the sheet, photographed by the teacher; it goes where the student's own photos would go. */
    @Transactional
    public PhotosDto uploadAsTeacher(Long attemptId, MultipartFile file) {
        QuizAttempt attempt = requirePaperAttempt(attemptId);
        Long photoItemId = photoItemOf(attempt.getQuiz().getId())
                .orElseThrow(() -> new InvalidQuizException("Testul nu are întrebări deschise pentru poze; bifează grilele."));
        return attemptService.uploadOpenPhoto(attemptId, photoItemId, file, attempt.getStudent().getEmail());
    }

    @Transactional
    public Optional<AnswerFeedbackDto> chooseAsTeacher(Long attemptId, Long itemId, Long optionId) {
        QuizAttempt attempt = requirePaperAttempt(attemptId);
        return attemptService.saveResponse(attemptId, itemId, optionId, attempt.getStudent().getEmail());
    }

    @Transactional
    public AttemptResultDto submitAsTeacher(Long attemptId) {
        QuizAttempt attempt = requirePaperAttempt(attemptId);
        return attemptService.submit(attemptId, attempt.getStudent().getEmail());
    }

    @Transactional(readOnly = true)
    public PaperAttemptDto attemptForTeacher(Long attemptId) {
        return view(requirePaperAttempt(attemptId));
    }

    // --- the student (QR code) ---

    @Transactional
    public PaperAttemptDto openForStudent(String token, String letter, String studentEmail) {
        User student = users.findByEmail(studentEmail).orElseThrow(() -> new QuizNotFoundException("User", null));
        PaperPrint print = prints.findByToken(token).orElseThrow(() -> new QuizNotFoundException("PaperPrint", null));
        requireLetter(letter, print);
        requireInClass(print, student);
        return view(open(print, student, letter));
    }

    // --- helpers ---

    private QuizAttempt open(PaperPrint print, User student, String letter) {
        return attempts.findByPaperPrintIdAndStudentId(print.getId(), student.getId()).orElseGet(() -> {
            Quiz quiz = quizzes.findById(print.getQuizId())
                    .orElseThrow(() -> new QuizNotFoundException("Quiz", print.getQuizId()));
            // read by the student with the QR code and by the teacher scanning for them
            if (attemptService.testStillOpen(quiz.getId(), student.getId())) {
                throw new InvalidQuizException("La acest test e deja o lucrare începută și netrimisă (în aplicație sau pe altă"
                        + " foaie). Trimite-o pe aceea, apoi scanează din nou.");
            }
            Instant now = Instant.now(clock);
            return attempts.saveAndFlush(QuizAttempt.onPaper(quiz, student, now, print, letter, now.plus(uploadWindow)));
        });
    }

    private PaperAttemptDto view(QuizAttempt attempt) {
        Long quizId = attempt.getQuiz().getId();
        Map<Long, ItemResponse> byItem = responses.findByAttemptId(attempt.getId()).stream()
                .collect(Collectors.toMap(r -> r.getItem().getId(), Function.identity()));
        Long photoItemId = photoItemOf(quizId).orElse(null);
        List<ChoiceDto> choices = new ArrayList<>();
        int number = 1;
        for (StudentItemDto item : attemptService.studentQuizOf(attempt).items()) {
            if (item.type() == QuizItemType.SINGLE_CHOICE) {
                List<ChoiceOptionDto> letters = new ArrayList<>();
                for (int i = 0; i < item.options().size(); i++) {
                    var option = item.options().get(i);
                    letters.add(new ChoiceOptionDto(option.id(), PaperVariants.letter(i), option.text()));
                }
                ItemResponse response = byItem.get(item.id());
                choices.add(new ChoiceDto(item.id(), number, item.statement(), letters,
                        response == null || response.getSelectedOption() == null ? null
                                : response.getSelectedOption().getId()));
            }
            number++;
        }
        ItemResponse photos = photoItemId == null ? null : byItem.get(photoItemId);
        return new PaperAttemptDto(attempt.getId(), quizId, attempt.getQuiz().getTitle(), attempt.getPaperVariant(),
                attempt.getStatus(), attempt.getDeadlineAt(), photoItemId,
                photos == null ? List.of() : photos.photoIds(), choices, attempt.getStudent().getFullName());
    }

    private int pages(QuizAttempt attempt) {
        return responses.findByAttemptId(attempt.getId()).stream().mapToInt(r -> r.photoIds().size()).sum();
    }

    /** The paper's pages all go to the test's first open question (the teacher grades every question from them). */
    private Optional<Long> photoItemOf(Long quizId) {
        return items.findByQuizIdOrderByPosition(quizId).stream()
                .filter(i -> i.getType() == QuizItemType.OPEN).map(QuizItem::getId).findFirst();
    }

    private PaperPrint requirePrint(Long printId) {
        return prints.findById(printId).orElseThrow(() -> new QuizNotFoundException("PaperPrint", printId));
    }

    private QuizAttempt requirePaperAttempt(Long attemptId) {
        return attempts.findById(attemptId).filter(QuizAttempt::isOnPaper)
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
    }

    private static char requireLetter(String letter, PaperPrint print) {
        if (letter == null || letter.length() != 1 || !PaperVariants.valid(letter.charAt(0), print.getVariants())) {
            throw new QuizNotFoundException("PaperVariant", print.getId());
        }
        return letter.charAt(0);
    }

    private void requireInClass(PaperPrint print, User student) {
        if (print.getSchoolClassId() == null
                || !enrollments.attends(student.getId(), print.getSchoolClassId())
                || !Objects.equals(student.getRole(), ro.mathlms.user.Role.STUDENT)) {
            throw new QuizNotFoundException("PaperPrint", print.getId());
        }
    }
}
