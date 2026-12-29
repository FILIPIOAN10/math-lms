package ro.mathlms.school;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.assignment.Assignment;
import ro.mathlms.assignment.AssignmentRepository;
import ro.mathlms.content.Book;
import ro.mathlms.content.BookRepository;
import ro.mathlms.content.Chapter;
import ro.mathlms.content.ChapterRepository;
import ro.mathlms.content.ClassArchiveService;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 7.5: two schools on real Postgres. A class has its owner plus co-teachers (FULL = everything the owner can do, GRADE
 * = read and grade only); a test shared with the school is read and copied by colleagues of that school only, never
 * edited; a principal reads their school's numbers and changes nothing; only the platform ADMIN runs the schools.
 * Every miss is a 404, like an id that does not exist.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class SchoolAccessIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private BookRepository bookRepository;
    @Autowired private ChapterRepository chapterRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private ClassArchiveService classArchive;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private AssignmentRepository assignmentRepository;
    @Autowired private ItemResponseRepository responseRepository;

    private String stamp;
    private long schoolA;
    private long schoolB;
    private User owner;      // school A, owns the class
    private User full;       // school A, co-teacher FULL
    private User grader;     // school A, co-teacher GRADE
    private User colleague;  // school A, nothing to do with the class
    private User stranger;   // school B
    private User principalA;
    private User student;
    private SchoolClass schoolClass;
    private SchoolClass classB;
    private Quiz quiz;
    private Assignment assignment;
    private QuizAttempt attempt;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        schoolA = school("Școala A " + stamp);
        schoolB = school("Școala B " + stamp);
        owner = active("owner", Role.TEACHER, schoolA);
        full = active("full", Role.TEACHER, schoolA);
        grader = active("grader", Role.TEACHER, schoolA);
        colleague = active("coleg", Role.TEACHER, schoolA);
        stranger = active("strain", Role.TEACHER, schoolB);
        principalA = active("director", Role.PRINCIPAL, schoolA);
        student = active("elev", Role.STUDENT, schoolA);

        schoolClass = classOf("8A " + stamp, owner, schoolA);
        classB = classOf("8B " + stamp, stranger, schoolB);
        enrollmentRepository.saveAndFlush(new Enrollment(student, schoolClass));
        coTeacher(full, "FULL");
        coTeacher(grader, "GRADE");

        quiz = new Quiz("Test 8A " + stamp, null);
        quiz.assignToClass(schoolClass);
        quiz.ownedBy(owner.getId());
        quiz = quizRepository.save(quiz);
        itemRepository.saveAndFlush(new QuizItem(quiz, 0, QuizItemType.OPEN, "Explică", 2, null));
        Instant now = Instant.now();
        assignment = assignmentRepository.saveAndFlush(new Assignment(quiz, schoolClass, now.plusSeconds(86400), now));
        attempt = new QuizAttempt(quiz, student);
        attempt.submit();
        attempt = attemptRepository.save(attempt);
    }

    private long school(String name) {
        return jdbc.queryForObject("insert into schools (name) values (?) returning id", Long.class, name);
    }

    private User active(String who, Role role, long school) {
        User user = User.registerLocal(who + "." + stamp + "@scoala.ro", "Nume " + who, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        User saved = userRepository.save(user);
        jdbc.update("update users set school_id = ? where id = ?", school, saved.getId());
        return saved;
    }

    private SchoolClass classOf(String name, User teacher, long school) {
        SchoolClass created = new SchoolClass(name, null);
        created.assignTeacher(teacher.getId());
        created = classRepository.saveAndFlush(created);
        jdbc.update("update school_classes set school_id = ? where id = ?", school, created.getId());
        return created;
    }

    private void coTeacher(User teacher, String permission) {
        jdbc.update("insert into class_teachers (school_class_id, teacher_id, permission) values (?, ?, ?)",
                schoolClass.getId(), teacher.getId(), permission);
    }

    private static RequestPostProcessor as(User account, String role) {
        return user(account.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + role),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private static RequestPostProcessor teacher(User account) {
        return as(account, "TEACHER");
    }

    private RequestPostProcessor admin() {
        return user("platforma." + stamp + "@scoala.ro").authorities(new SimpleGrantedAuthority("ROLE_ADMIN"),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    @Test
    void theOwnerKeepsTheirClassWithoutAnyCoTeacherRowAndANewClassJoinsTheirSchool() throws Exception {
        assertThat(jdbc.queryForObject("select count(*) from class_teachers where teacher_id = ?", Long.class,
                owner.getId())).isZero();
        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(owner))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/quizzes/" + quiz.getId()).with(teacher(owner))).andExpect(status().isOk());

        mockMvc.perform(post("/api/admin/classes").with(teacher(owner)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Nouă " + stamp + "\"}"))
                .andExpect(status().isCreated());
        assertThat(jdbc.queryForObject("select school_id from school_classes where name = ?", Long.class,
                "Nouă " + stamp)).isEqualTo(schoolA);
    }

    @Test
    void aFullCoTeacherWorksTheClassLikeTheOwner() throws Exception {
        mockMvc.perform(get("/api/classes").with(teacher(full)))
                .andExpect(jsonPath("$[*].id", hasItem(schoolClass.getId().intValue())));
        mockMvc.perform(get("/api/admin/quizzes").with(teacher(full)))
                .andExpect(jsonPath("$[*].id", hasItem(quiz.getId().intValue())));
        mockMvc.perform(get("/api/admin/students/" + student.getId()).with(teacher(full))).andExpect(status().isOk());
        mockMvc.perform(put("/api/admin/classes/" + schoolClass.getId()).with(teacher(full)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"8A bis " + stamp + "\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/admin/assignments/" + assignment.getId()).with(teacher(full)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dueAt\":\"" + Instant.now().plusSeconds(172800) + "\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/quiz/attempts/" + attempt.getId()).with(teacher(full)))
                .andExpect(status().isOk());
    }

    @Test
    void aGradingCoTeacherReadsAndGradesButChangesNothingElse() throws Exception {
        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(grader))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/quizzes/" + quiz.getId()).with(teacher(grader))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/quiz/attempts").with(teacher(grader)))
                .andExpect(jsonPath("$[*].attemptId", hasItem(attempt.getId().intValue())));
        mockMvc.perform(get("/api/admin/quiz/attempts/" + attempt.getId()).with(teacher(grader)))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/admin/quiz/attempts/" + attempt.getId() + "/comment").with(teacher(grader))
                        .with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"comment\":\"Bine\"}"))
                .andExpect(status().is2xxSuccessful());

        mockMvc.perform(put("/api/admin/classes/" + schoolClass.getId()).with(teacher(grader)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Intrus " + stamp + "\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/admin/assignments/" + assignment.getId()).with(teacher(grader)).with(csrf()))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/admin/quizzes/" + quiz.getId()).with(teacher(grader)).with(csrf()))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/admin/classes/" + schoolClass.getId() + "/teachers").with(teacher(grader))
                        .with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + colleague.getEmail() + "\",\"permission\":\"FULL\"}"))
                .andExpect(status().isNotFound());
        assertThat(assignmentRepository.findById(assignment.getId())).isPresent();
        assertThat(quizRepository.findById(quiz.getId())).isPresent();
    }

    @Test
    void theOwnerAddsAndRemovesCoTeachersOnlyFromTheirSchool() throws Exception {
        mockMvc.perform(post("/api/admin/classes/" + schoolClass.getId() + "/teachers").with(teacher(owner))
                        .with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + colleague.getEmail() + "\",\"permission\":\"GRADE\"}"))
                .andExpect(status().isCreated());
        mockMvc.perform(get("/api/admin/classes/" + schoolClass.getId() + "/teachers").with(teacher(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].email", hasItem(colleague.getEmail())))
                .andExpect(jsonPath("$[?(@.owner == true)].email", hasItem(owner.getEmail())));
        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(colleague))).andExpect(status().isOk());

        // a teacher of another school cannot be added (and is told nothing about that school)
        mockMvc.perform(post("/api/admin/classes/" + schoolClass.getId() + "/teachers").with(teacher(owner))
                        .with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + stranger.getEmail() + "\",\"permission\":\"FULL\"}"))
                .andExpect(status().isNotFound());
        // nor another school's class touched
        mockMvc.perform(get("/api/admin/classes/" + classB.getId() + "/teachers").with(teacher(owner)))
                .andExpect(status().isNotFound());

        mockMvc.perform(delete("/api/admin/classes/" + schoolClass.getId() + "/teachers/" + colleague.getId())
                        .with(teacher(owner)).with(csrf()))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(colleague)))
                .andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject("select count(*) from admin_audit_log where action = 'CLASS_TEACHER_ADDED'"
                + " and entity_id = ?", Long.class, schoolClass.getId())).isEqualTo(1);
    }

    @Test
    void aSharedTestIsReadAndCopiedByTheSchoolButEditedOnlyByItsAuthor() throws Exception {
        // only the author shares
        mockMvc.perform(put("/api/admin/quizzes/" + quiz.getId() + "/sharing").with(teacher(full)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"shared\":true}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/admin/quizzes/" + quiz.getId()).with(teacher(colleague)))
                .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/admin/quizzes/" + quiz.getId() + "/sharing").with(teacher(owner)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"shared\":true}"))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/admin/quizzes/school").with(teacher(colleague)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem(quiz.getId().intValue())))
                .andExpect(jsonPath("$[?(@.id == " + quiz.getId() + ")].author", hasItem("Nume Owner")));
        mockMvc.perform(get("/api/admin/quizzes/" + quiz.getId()).with(teacher(colleague))).andExpect(status().isOk());
        mockMvc.perform(delete("/api/admin/quizzes/" + quiz.getId()).with(teacher(colleague)).with(csrf()))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/admin/quizzes/" + quiz.getId() + "/items").with(teacher(colleague)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"type\":\"OPEN\",\"statement\":\"Intrus\",\"points\":1}"))
                .andExpect(status().isNotFound());

        String copy = mockMvc.perform(post("/api/admin/quizzes/" + quiz.getId() + "/copy").with(teacher(colleague))
                        .with(csrf()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.schoolClassId").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        long copyId = Long.parseLong(copy.replaceAll(".*\"id\":(\\d+).*", "$1"));
        assertThat(quizRepository.findById(copyId).orElseThrow().getTeacherId()).isEqualTo(colleague.getId());

        // another school sees nothing of it
        mockMvc.perform(get("/api/admin/quizzes/school").with(teacher(stranger)))
                .andExpect(jsonPath("$[*].id", not(hasItem(quiz.getId().intValue()))));
        mockMvc.perform(get("/api/admin/quizzes/" + quiz.getId()).with(teacher(stranger)))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/admin/quizzes/" + quiz.getId() + "/copy").with(teacher(stranger)).with(csrf()))
                .andExpect(status().isNotFound());
    }

    /** A chapter lives in one class's book: a colleague's copy starts without it, on the test and on its questions. */
    @Test
    void aColleaguesCopyLeavesTheAuthorsChaptersBehind() throws Exception {
        Book book = bookRepository.saveAndFlush(new Book(schoolClass, "Culegere", null));
        Chapter chapter = chapterRepository.saveAndFlush(new Chapter(book, "Fracții", null));
        jdbc.update("update quizzes set shared_with_school = true, chapter_id = ? where id = ?",
                chapter.getId(), quiz.getId());
        jdbc.update("update quiz_items set chapter_id = ? where quiz_id = ?", chapter.getId(), quiz.getId());

        long authors = copyBy(owner);
        mockMvc.perform(get("/api/admin/quizzes/" + authors).with(teacher(owner)))
                .andExpect(jsonPath("$.chapterId").value(chapter.getId().intValue()))
                .andExpect(jsonPath("$.items[0].chapterId").value(chapter.getId().intValue()));

        long colleagues = copyBy(colleague);
        mockMvc.perform(get("/api/admin/quizzes/" + colleagues).with(teacher(colleague)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.chapterId").doesNotExist())
                .andExpect(jsonPath("$.items[0].chapterId").doesNotExist());

        // Their copy has no class yet; the author's chapter is still not theirs to use
        saveQuestion(colleague, colleagues, chapter.getId()).andExpect(status().isNotFound());
        saveQuestion(colleague, colleagues, null).andExpect(status().isOk());
    }

    /** An administrator's test for every student, given to the class: its questions practise another class's chapter. */
    @Test
    void aCoTeacherSavesAQuestionWithTheChapterItAlreadyHas() throws Exception {
        Book elsewhere = bookRepository.saveAndFlush(new Book(classB, "Culegere", null));
        Chapter already = chapterRepository.saveAndFlush(new Chapter(elsewhere, "Rapoarte", null));
        Chapter another = chapterRepository.saveAndFlush(new Chapter(elsewhere, "Procente", null));
        jdbc.update("update quizzes set school_class_id = null, teacher_id = null where id = ?", quiz.getId());
        jdbc.update("update quiz_items set chapter_id = ? where quiz_id = ?", already.getId(), quiz.getId());

        saveQuestion(full, quiz.getId(), already.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.chapterId").value(already.getId().intValue()));
        saveQuestion(full, quiz.getId(), another.getId()).andExpect(status().isNotFound());
    }

    /** What the editor's list offers is accepted: a teacher also sees the chapters of a class they only grade. */
    @Test
    void aGradingCoTeacherMayTagTheirOwnCopyWithTheClassesChapters() throws Exception {
        Book book = bookRepository.saveAndFlush(new Book(schoolClass, "Culegere", null));
        Chapter chapter = chapterRepository.saveAndFlush(new Chapter(book, "Fracții", null));
        jdbc.update("update quizzes set shared_with_school = true, school_class_id = null where id = ?", quiz.getId());

        mockMvc.perform(get("/api/admin/chapters").with(teacher(grader)))
                .andExpect(jsonPath("$[*].id", hasItem(chapter.getId().intValue())));
        saveQuestion(grader, copyBy(grader), chapter.getId()).andExpect(status().isOk());
    }

    /** Sends the test's first question as the editor does, with this chapter ({@code null}: none). */
    private ResultActions saveQuestion(User who, long testId, Long chapterId) throws Exception {
        long question = itemRepository.findByQuizIdOrderByPosition(testId).getFirst().getId();
        return mockMvc.perform(put("/api/admin/quiz-items/" + question).with(teacher(who)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"OPEN\",\"position\":0,\"statement\":\"Explică\",\"points\":2,\"chapterId\":"
                        + chapterId + "}"));
    }

    private long copyBy(User who) throws Exception {
        String copy = mockMvc.perform(post("/api/admin/quizzes/" + quiz.getId() + "/copy").with(teacher(who)).with(csrf()))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return Long.parseLong(copy.replaceAll(".*\"id\":(\\d+).*", "$1"));
    }

    @Test
    void aPrincipalReadsTheirSchoolsNumbersAndChangesNothing() throws Exception {
        String classes = mockMvc.perform(get("/api/principal/classes").with(as(principalA, "PRINCIPAL")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem(schoolClass.getId().intValue())))
                .andExpect(jsonPath("$[*].id", not(hasItem(classB.getId().intValue()))))
                .andReturn().getResponse().getContentAsString();
        assertThat(classes).doesNotContain("Nume elev");
        String detail = mockMvc.perform(get("/api/principal/classes/" + schoolClass.getId())
                        .with(as(principalA, "PRINCIPAL")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.students").value(1))
                .andReturn().getResponse().getContentAsString();
        assertThat(detail).doesNotContain("Nume elev");
        mockMvc.perform(get("/api/principal/classes/" + classB.getId()).with(as(principalA, "PRINCIPAL")))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/admin/quizzes").with(as(principalA, "PRINCIPAL"))).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/classes").with(as(principalA, "PRINCIPAL")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Director " + stamp + "\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/principal/classes").with(teacher(owner))).andExpect(status().isForbidden());
    }

    /** With one paper the average IS that student's grade, name or no name. */
    @Test
    void aPrincipalSeesAnAverageOnlyOnceFiveStudentsAreInIt() throws Exception {
        gradedPapers(quiz, 4, 2);
        principalClass().andExpect(jsonPath("$.average").value(nullValue()))
                .andExpect(jsonPath("$.averageHidden").value(true))
                .andExpect(jsonPath("$.tests[0].papers").value(4))
                .andExpect(jsonPath("$.tests[0].average").value(nullValue()))
                .andExpect(jsonPath("$.tests[0].averageHidden").value(true));

        gradedPapers(quiz, 1, 1);

        principalClass().andExpect(jsonPath("$.average").value(90.0))
                .andExpect(jsonPath("$.averageHidden").value(false))
                .andExpect(jsonPath("$.tests[0].average").value(90.0))
                .andExpect(jsonPath("$.tests[0].averageHidden").value(false));
        mockMvc.perform(get("/api/principal/classes").with(as(principalA, "PRINCIPAL")))
                .andExpect(jsonPath("$[0].average").value(90.0)).andExpect(jsonPath("$[0].averageHidden").value(false));
    }

    /** Else the class average, beside the averages shown, would give away the hidden one. */
    @Test
    void aTestWithTooFewStudentsStaysOutOfTheClassAverageToo() throws Exception {
        gradedPapers(quiz, 5, 2);
        Quiz small = new Quiz("Recuperare " + stamp, null);
        small.assignToClass(schoolClass);
        small = quizRepository.save(small);
        itemRepository.saveAndFlush(new QuizItem(small, 0, QuizItemType.OPEN, "Explică", 2, null));
        gradedPapers(small, 1, 0);

        principalClass().andExpect(jsonPath("$.average").value(100.0))
                .andExpect(jsonPath("$.tests[?(@.quizId == " + small.getId() + ")].averageHidden", hasItem(true)))
                .andExpect(jsonPath("$.tests[?(@.quizId == " + quiz.getId() + ")].average", hasItem(100.0)));
    }

    @Test
    void aClassWithNothingGradedHasNoAverageAndHidesNone() throws Exception {
        principalClass().andExpect(jsonPath("$.average").value(nullValue()))
                .andExpect(jsonPath("$.averageHidden").value(false))
                .andExpect(jsonPath("$.tests[0].averageHidden").value(false));
    }

    private ResultActions principalClass() throws Exception {
        return mockMvc.perform(get("/api/principal/classes/" + schoolClass.getId()).with(as(principalA, "PRINCIPAL")))
                .andExpect(status().isOk());
    }

    /** New students of the class, each with a graded paper at {@code of}, all with the same points (out of 2). */
    private void gradedPapers(Quiz of, int students, int points) {
        QuizItem item = itemRepository.findAll().stream()
                .filter(i -> i.getQuiz().getId().equals(of.getId())).findFirst().orElseThrow();
        for (int i = 0; i < students; i++) {
            User one = active("nota" + System.nanoTime(), Role.STUDENT, schoolA);
            enrollmentRepository.saveAndFlush(new Enrollment(one, schoolClass));
            QuizAttempt paper = new QuizAttempt(of, one);
            paper.submit();
            paper = attemptRepository.saveAndFlush(paper);
            ItemResponse response = new ItemResponse(paper, item);
            response.gradeManual(points, null);
            responseRepository.saveAndFlush(response);
            jdbc.update("update quiz_attempts set status = 'GRADED', score = ? where id = ?", points, paper.getId());
        }
    }

    @Test
    void aPrincipalSeesOnlyTheClassesOfThisYear() throws Exception {
        classArchive.archive(schoolClass.getId());

        mockMvc.perform(get("/api/principal/classes").with(as(principalA, "PRINCIPAL")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", not(hasItem(schoolClass.getId().intValue()))));
        mockMvc.perform(get("/api/principal/classes/" + schoolClass.getId()).with(as(principalA, "PRINCIPAL")))
                .andExpect(status().isNotFound());
    }

    @Test
    void aPrincipalReadsNumbersNotTheClassesTheirBooksOrChapters() throws Exception {
        for (SchoolClass any : new SchoolClass[]{schoolClass, classB}) {
            Book book = bookRepository.saveAndFlush(new Book(any, "Culegere " + any.getId() + " " + stamp, null));
            Chapter chapter = chapterRepository.saveAndFlush(new Chapter(book, "Capitol " + stamp, null));
            for (String url : new String[]{"/api/classes/" + any.getId(), "/api/classes/" + any.getId() + "/books",
                    "/api/books/" + book.getId(), "/api/books/" + book.getId() + "/chapters",
                    "/api/chapters/" + chapter.getId(), "/api/chapters/" + chapter.getId() + "/exercises"}) {
                mockMvc.perform(get(url).with(as(principalA, "PRINCIPAL"))).andExpect(status().isNotFound());
            }
        }
        mockMvc.perform(get("/api/classes").with(as(principalA, "PRINCIPAL")))
                .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void aCoTeacherTakenOutOfTheSchoolLosesItsClasses() throws Exception {
        mockMvc.perform(delete("/api/admin/schools/" + schoolA + "/members/" + full.getId()).with(admin()).with(csrf()))
                .andExpect(status().isNoContent());

        assertSeesNothingOfTheClass(full);
        // the others of the school stay
        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(grader))).andExpect(status().isOk());
        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(owner))).andExpect(status().isOk());
        assertThat(removals(full)).isEqualTo(1);
    }

    @Test
    void aCoTeacherWhoMovesToAnotherSchoolLosesTheOldOnesClasses() throws Exception {
        putInSchool(schoolB, grader);

        assertSeesNothingOfTheClass(grader);
        assertThat(removals(grader)).isEqualTo(1);
    }

    @Test
    void aMemberSetAgainInTheSameSchoolKeepsTheirClasses() throws Exception {
        putInSchool(schoolA, full);

        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(full))).andExpect(status().isOk());
        assertThat(removals(full)).isZero();
    }

    @Test
    void anOwnerWhoMovesTakesTheClassButNotTheOldSchoolsCoTeachers() throws Exception {
        putInSchool(schoolB, owner);

        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(owner))).andExpect(status().isOk());
        assertSeesNothingOfTheClass(full);
        assertSeesNothingOfTheClass(grader);
        mockMvc.perform(get("/api/principal/classes/" + schoolClass.getId()).with(as(principalA, "PRINCIPAL")))
                .andExpect(status().isNotFound());
    }

    /** A new school is filled one teacher at a time: the colleague not added yet must not lose the class meanwhile. */
    @Test
    void aClassJoiningItsFirstSchoolKeepsTheCoTeacherWhoIsAddedAfterTheOwner() throws Exception {
        jdbc.update("update users set school_id = null where id in (?, ?)", owner.getId(), full.getId());
        jdbc.update("update school_classes set school_id = null where id = ?", schoolClass.getId());

        putInSchool(schoolA, owner);
        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(full))).andExpect(status().isOk());
        putInSchool(schoolA, full);

        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(full))).andExpect(status().isOk());
        assertThat(removals(full)).isZero();
    }

    @Test
    void aClassGivenToAnotherSchoolsTeacherLeavesTheOldSchool() throws Exception {
        mockMvc.perform(put("/api/admin/classes/" + schoolClass.getId() + "/teacher").with(admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"teacherId\":" + stranger.getId() + "}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(stranger))).andExpect(status().isOk());
        assertSeesNothingOfTheClass(full);
        mockMvc.perform(get("/api/principal/classes/" + schoolClass.getId()).with(as(principalA, "PRINCIPAL")))
                .andExpect(status().isNotFound());
        assertThat(removals(full)).isEqualTo(1);
    }

    @Test
    void aClassGivenToAColleagueKeepsItsCoTeachers() throws Exception {
        mockMvc.perform(put("/api/admin/classes/" + schoolClass.getId() + "/teacher").with(admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"teacherId\":" + colleague.getId() + "}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/classes/" + schoolClass.getId()).with(teacher(full))).andExpect(status().isOk());
        mockMvc.perform(get("/api/principal/classes/" + schoolClass.getId()).with(as(principalA, "PRINCIPAL")))
                .andExpect(status().isOk());
    }

    private void putInSchool(long school, User teacher) throws Exception {
        mockMvc.perform(put("/api/admin/schools/" + school + "/members").with(admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + teacher.getEmail() + "\",\"role\":\"TEACHER\"}"))
                .andExpect(status().isNoContent());
    }

    private void assertSeesNothingOfTheClass(User teacher) throws Exception {
        for (String url : new String[]{"/api/classes/" + schoolClass.getId(),
                "/api/admin/classes/" + schoolClass.getId() + "/grades", "/api/admin/students/" + student.getId(),
                "/api/admin/quiz/attempts/" + attempt.getId()}) {
            mockMvc.perform(get(url).with(teacher(teacher))).andExpect(status().isNotFound());
        }
        mockMvc.perform(get("/api/admin/quiz/attempts").with(teacher(teacher)))
                .andExpect(jsonPath("$[*].attemptId", not(hasItem(attempt.getId().intValue()))));
    }

    private long removals(User teacher) {
        return jdbc.queryForObject("select count(*) from admin_audit_log where action = 'CLASS_TEACHER_REMOVED'"
                + " and entity_id = ? and related_user_id = ?", Long.class, schoolClass.getId(), teacher.getId());
    }

    @Test
    void onlyThePlatformAdminRunsSchools() throws Exception {
        mockMvc.perform(get("/api/admin/schools").with(teacher(owner))).andExpect(status().isForbidden());
        String created = mockMvc.perform(post("/api/admin/schools").with(admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Școala C " + stamp + "\",\"city\":\"Cluj\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        long schoolC = Long.parseLong(created.replaceAll(".*\"id\":(\\d+).*", "$1"));

        mockMvc.perform(put("/api/admin/schools/" + schoolC + "/members").with(admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + stranger.getEmail() + "\",\"role\":\"PRINCIPAL\"}"))
                .andExpect(status().isNoContent());
        User moved = userRepository.findById(stranger.getId()).orElseThrow();
        assertThat(moved.getRole()).isEqualTo(Role.PRINCIPAL);
        assertThat(jdbc.queryForObject("select school_id from users where id = ?", Long.class, stranger.getId()))
                .isEqualTo(schoolC);
        // the teacher's own classes go with them
        assertThat(jdbc.queryForObject("select school_id from school_classes where id = ?", Long.class,
                classB.getId())).isEqualTo(schoolC);
        mockMvc.perform(get("/api/admin/schools/" + schoolC + "/members").with(admin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].email", hasItem(stranger.getEmail())));
        // a student cannot be made a principal
        mockMvc.perform(put("/api/admin/schools/" + schoolC + "/members").with(admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + student.getEmail() + "\",\"role\":\"PRINCIPAL\"}"))
                .andExpect(status().isBadRequest());
    }
}
