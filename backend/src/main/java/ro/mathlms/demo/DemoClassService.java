package ro.mathlms.demo;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.content.ContentInUseException;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.content.EnrollmentService;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.content.SchoolClassService;
import ro.mathlms.gdpr.GdprErasureService;
import ro.mathlms.quiz.AttemptGradingService;
import ro.mathlms.quiz.ItemRequest;
import ro.mathlms.quiz.OptionRequest;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizAdminService.BuiltInTemplate;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizDtos.ItemDto;
import ro.mathlms.quiz.QuizDtos.OptionDto;
import ro.mathlms.quiz.QuizItemService;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * „Clasă de probă" (V140): a class a new teacher can look around in before they have students. Its six made-up students
 * are accounts nobody can sign in to, and their papers were handed in through the same services a real student uses, so
 * every page - grading, statistics, gradebook - shows what it would show later. One paper waits for its grade. The class
 * goes with everything in it: test, papers, photos, accounts.
 */
@Service
public class DemoClassService {

    private static final String NAME = "Clasă de probă";

    /** What each student answered: the option chosen per grilă, the number typed, the photo, and the grade of the photo. */
    private record Paper(String student, int[] options, String number, String photo, Integer points, String comment) {
    }

    private static final String GOOD = "rezolvare-buna.jpg";
    private static final String HALF = "rezolvare-pe-jumatate.jpg";

    private static final List<Paper> PAPERS = List.of(
            new Paper("Ana Probă", new int[] {0, 0, 0}, "36", GOOD, 4, "Foarte clar scris. Bravo!"),
            new Paper("Bogdan Probă", new int[] {0, 0, 1}, "36", GOOD, 4, null),
            new Paper("Cristina Probă", new int[] {0, 1, 1}, "36", HALF, 2, "20 de lei e reducerea. Mai trebuia scăzută din preț."),
            new Paper("Dan Probă", new int[] {0, 2, 0}, "24", HALF, 2, "Citește încă o dată ce se cere: prețul nou."),
            new Paper("Elena Probă", new int[] {1, 1, 1}, "12", null, 0, null),
            new Paper("Florin Probă", new int[] {0, 0, 0}, "36", HALF, null, null)); // waits for its grade

    private final SchoolClassService classService;
    private final SchoolClassRepository classes;
    private final EnrollmentService enrollments;
    private final UserRepository users;
    private final QuizAdminService quizzes;
    private final QuizItemService items;
    private final QuizAttemptService attempts;
    private final AttemptGradingService grading;
    private final GdprErasureService erasure;

    public DemoClassService(SchoolClassService classService, SchoolClassRepository classes, EnrollmentService enrollments,
                            UserRepository users, QuizAdminService quizzes, QuizItemService items,
                            QuizAttemptService attempts, AttemptGradingService grading, GdprErasureService erasure) {
        this.classService = classService;
        this.classes = classes;
        this.enrollments = enrollments;
        this.users = users;
        this.quizzes = quizzes;
        this.items = items;
        this.attempts = attempts;
        this.grading = grading;
        this.erasure = erasure;
    }

    /** The teacher's own demo class; a second one while the first is there is refused. */
    @Transactional
    public SchoolClass create(String teacherEmail) {
        Long teacher = lock(teacherEmail);
        if (!classes.findByTeacherIdAndDemoTrue(teacher).isEmpty()) {
            throw new ContentInUseException("Ai deja o clasă de probă.");
        }
        SchoolClass demo = classService.createDemo(NAME, "Elevi inventați, ca să vezi cum arată aplicația.");
        Quiz test = quizzes.createFromBuiltIn(BuiltInTemplate.SHORT_TEST, "Test de probă: procente și ecuații", demo.getId());
        List<ItemDto> questions = questions(test.getId());
        quizzes.setPublished(test.getId(), true);
        for (Paper paper : PAPERS) {
            User student = users.save(User.demoStudent(
                    emailPrefix(demo.getId()) + UUID.randomUUID() + EmailService.DEMO_DOMAIN, paper.student()));
            enrollments.enroll(demo.getId(), student.getId());
            handIn(paper, student.getEmail(), test.getId(), questions);
        }
        return demo;
    }

    /** Deletes the teacher's demo class with its test, papers, files and students; none = 404. */
    @Transactional
    public void delete(String teacherEmail) {
        List<SchoolClass> mine = classes.findByTeacherIdAndDemoTrue(lock(teacherEmail));
        if (mine.isEmpty()) {
            throw new ContentNotFoundException("Nu ai o clasă de probă.");
        }
        for (Long classId : mine.stream().map(SchoolClass::getId).toList()) {
            List<Long> students = users.findDemoIds(emailPrefix(classId));
            classService.delete(classId, true, true);
            if (!students.isEmpty()) {
                quizzes.deletePapersOf(students); // on a test for everybody, entered from paper
                students.forEach(erasure::removeDemoStudent);
            }
        }
    }

    /** One request at a time per teacher: a double press must not make two classes. */
    private Long lock(String email) {
        return users.findIdByEmail(email).flatMap(users::lockById).map(User::getId)
                .orElseThrow(() -> new UserNotFoundException("No account for " + email));
    }

    /** The address says the class, so that a student taken out of it is still found when it goes. */
    private static String emailPrefix(Long classId) {
        return "demo-" + classId + "-";
    }

    private List<ItemDto> questions(Long testId) {
        List<ItemDto> added = new ArrayList<>();
        for (ItemRequest question : List.of(
                grila(0, "Cât este $20\\%$ din $150$?", "Calculezi $\\frac{20}{100} \\cdot 150 = 30$.",
                        new OptionRequest(0, "$30$", true),
                        new OptionRequest(1, "$3$", false, "Ai calculat $2\\%$, nu $20\\%$."),
                        new OptionRequest(2, "$130$", false, "Ai scăzut $20$ din $150$.")),
                grila(1, "Soluția ecuației $2x + 3 = 11$ este:", "$2x = 11 - 3 = 8$, deci $x = 4$.",
                        new OptionRequest(0, "$4$", true),
                        new OptionRequest(1, "$8$", false, "Ai scăzut $3$, dar n-ai mai împărțit la $2$."),
                        new OptionRequest(2, "$7$", false, "Ai adunat $3$ în loc să-l scazi.")),
                grila(2, "Rezultatul calculului $2 + 3 \\cdot 4$ este:", "Întâi înmulțirea: $3 \\cdot 4 = 12$, apoi $2 + 12 = 14$.",
                        new OptionRequest(0, "$14$", true),
                        new OptionRequest(1, "$20$", false, "Ai făcut adunarea înaintea înmulțirii."),
                        new OptionRequest(2, "$24$", false, "Ai înmulțit toate numerele.")),
                new ItemRequest(QuizItemType.NUMERIC, 3, "Aria unui pătrat cu latura de $6$ cm este … cm$^2$.", 2,
                        "$A = l^2 = 36$ cm$^2$.", null, null, null, null, null, null, null, "36"),
                new ItemRequest(QuizItemType.OPEN, 4, "Un tricou costă $80$ de lei. Cât costă după o reducere de $25\\%$?", 4,
                        "Reducerea: $25\\% \\cdot 80 = 20$ lei (2p); prețul nou: $80 - 20 = 60$ lei (2p).",
                        null, null, null, null, null, null))) {
            added.add(items.addItem(testId, question));
        }
        return added;
    }

    private static ItemRequest grila(int position, String statement, String solution, OptionRequest... options) {
        return new ItemRequest(QuizItemType.SINGLE_CHOICE, position, statement, 2, solution, List.of(options), null, null,
                null, null, null);
    }

    /** As the student would: start, answer, photograph the solution, hand in. Then the teacher's points, if they come. */
    private void handIn(Paper paper, String student, Long testId, List<ItemDto> questions) {
        Long attempt = attempts.startAttempt(testId, student).attemptId();
        for (int i = 0; i < paper.options().length; i++) {
            OptionDto chosen = questions.get(i).options().get(paper.options()[i]);
            attempts.saveResponse(attempt, questions.get(i).id(), chosen.id(), student);
        }
        attempts.saveNumericResponse(attempt, questions.get(3).id(), paper.number(), null, null, student);
        Long open = questions.get(4).id();
        if (paper.photo() != null) {
            attempts.uploadOpenPhoto(attempt, open, new Photo(paper.photo()), student);
        }
        attempts.submit(attempt, student);
        if (paper.points() != null) {
            grading.gradeOpenResponse(attempt, open, paper.points(), paper.comment());
            grading.finalizeGrading(attempt);
        }
    }

    /** A page of the made-up solutions (resources/demo), handed over like an upload. */
    private record Photo(String name) implements MultipartFile {

        @Override
        public String getName() {
            return "file";
        }

        @Override
        public String getOriginalFilename() {
            return name;
        }

        @Override
        public String getContentType() {
            return "image/jpeg";
        }

        @Override
        public boolean isEmpty() {
            return false;
        }

        @Override
        public long getSize() {
            return getBytes().length;
        }

        @Override
        public byte[] getBytes() {
            try {
                return new ClassPathResource("demo/" + name).getContentAsByteArray();
            } catch (IOException e) {
                throw new UncheckedIOException("Missing demo photo " + name, e);
            }
        }

        @Override
        public InputStream getInputStream() {
            return new ByteArrayInputStream(getBytes());
        }

        @Override
        public void transferTo(java.io.File destination) throws IOException {
            Files.write(Path.of(destination.getPath()), getBytes());
        }
    }
}
