package ro.mathlms.content;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockPart;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.assignment.Assignment;
import ro.mathlms.assignment.AssignmentRepository;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * The archive of classes and the new school year, over HTTP on real Postgres. A class in the archive is out of its
 * students' and their parents' sight, its teachers still read its grades but change nothing in it, and it comes back
 * whole. The new school year opens the next classes with the same students, all or nothing.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ClassArchiveIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private BookRepository bookRepository;
    @Autowired private ChapterRepository chapterRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private AssignmentRepository assignmentRepository;

    private String stamp;
    /** The school year a class put away today is named after. */
    private String year;
    private User prof;
    private User full;     // co-teacher, may do everything
    private User grader;   // co-teacher, only grades
    private User stranger; // teaches something else
    private User admin;
    private User ana;
    private User dan;
    private User parent;   // Ana's
    private SchoolClass eighth;
    private Enrollment anaIn8;
    private Book book;
    private Chapter chapter;
    private Quiz test;     // the class's own, taken and graded
    private Quiz open;     // for every student, given to the class as homework
    private Assignment homework;

    @BeforeEach
    void setUp() throws Exception {
        stamp = String.valueOf(System.nanoTime());
        year = SchoolYear.endingOn(LocalDate.now(ZoneId.of("Europe/Bucharest")));
        prof = active("prof", Role.TEACHER);
        full = active("coprof", Role.TEACHER);
        grader = active("corector", Role.TEACHER);
        stranger = active("strain", Role.TEACHER);
        admin = active("admin", Role.ADMIN);
        parent = active("parinte", Role.PARENT);
        dan = active("dan", Role.STUDENT);
        ana = active("ana", Role.STUDENT);
        ana.linkParent(parent);
        ana = userRepository.save(ana);

        eighth = classOf("8A " + stamp, prof);
        anaIn8 = enrollmentRepository.saveAndFlush(new Enrollment(ana, eighth));
        enrollmentRepository.saveAndFlush(new Enrollment(dan, eighth));
        coTeacher(full, "FULL");
        coTeacher(grader, "GRADE");
        book = bookRepository.save(new Book(eighth, "Culegere", null));
        chapter = chapterRepository.saveAndFlush(new Chapter(book, "Radicali", null));

        test = quiz("Teză " + stamp, eighth, prof);
        QuizAttempt paper = new QuizAttempt(test, ana);
        paper.submit();
        paper.markGraded(3);
        attemptRepository.saveAndFlush(paper);
        open = quiz("Pentru toți " + stamp, null, admin);
        Instant now = Instant.now();
        homework = assignmentRepository.saveAndFlush(new Assignment(open, eighth, now.plus(2, ChronoUnit.HOURS), now));
    }

    // --- one class ---

    @Test
    void anArchivedClassLeavesTheListsAndFreesItsName() throws Exception {
        JsonNode archived = body(send(prof, "POST", "/api/admin/classes/" + eighth.getId() + "/archive", null), 200);

        assertThat(archived.get("name").asString()).isEqualTo("8A " + stamp + " (" + year + ")");
        assertThat(Instant.parse(archived.get("archivedAt").asString())).isBetween(Instant.now().minusSeconds(60), Instant.now());
        assertThat(ids(prof, "/api/classes")).doesNotContain(eighth.getId());
        assertThat(ids(admin, "/api/classes")).doesNotContain(eighth.getId());
        assertThat(ids(prof, "/api/admin/classes/archived")).containsExactly(eighth.getId());
        assertThat(ids(grader, "/api/admin/classes/archived")).containsExactly(eighth.getId());
        assertThat(ids(admin, "/api/admin/classes/archived")).contains(eighth.getId());
        assertThat(ids(stranger, "/api/admin/classes/archived")).isEmpty();
        assertThat(ids(prof, "/api/admin/chapters")).isEmpty();
        assertThat(ids(prof, "/api/admin/assignments")).isEmpty();
        assertThat(ids(admin, "/api/admin/assignments")).doesNotContain(homework.getId());

        assertThat(send(prof, "POST", "/api/admin/classes", Map.of("name", "8A " + stamp)).getStatus()).isEqualTo(201);
        assertThat(send(prof, "POST", "/api/admin/classes/" + eighth.getId() + "/archive", null).getStatus())
                .as("already there").isEqualTo(409);
        assertThat(journal(eighth.getId())).containsExactly("CLASS_ARCHIVED");
    }

    @Test
    void aSecondClassOfTheSameNameAndYearGetsANumber() throws Exception {
        archive(eighth);
        SchoolClass again = classOf("8A " + stamp, prof);

        assertThat(body(send(prof, "POST", "/api/admin/classes/" + again.getId() + "/archive", null), 200)
                .get("name").asString()).isEqualTo("8A " + stamp + " (" + year + ") 2");
    }

    @Test
    void theClassIsOutOfItsStudentsAndParentsSightButTheirResultsStay() throws Exception {
        body(send(prof, "POST", "/api/admin/classes/" + eighth.getId() + "/announcements",
                Map.of("body", "Ultima oră", "pinned", false, "visibleToParents", true, "sendEmail", false)), 201);
        assertThat(ids(ana, "/api/classes")).containsExactly(eighth.getId());
        assertThat(ids(parent, "/api/classes")).containsExactly(eighth.getId());
        assertThat(ids(ana, "/api/quiz/quizzes")).contains(test.getId());
        assertThat(ids(ana, "/api/quiz/assignments")).containsExactly(homework.getId());
        assertThat(ids(ana, "/api/student/announcements")).hasSize(1);
        assertThat(ids(parent, "/api/parent/announcements")).hasSize(1);
        assertThat(get(ana, "/api/classes/" + eighth.getId() + "/books").getStatus()).isEqualTo(200);

        archive(eighth);

        for (User reader : List.of(ana, parent)) {
            assertThat(ids(reader, "/api/classes")).isEmpty();
            assertThat(get(reader, "/api/classes/" + eighth.getId()).getStatus()).isEqualTo(404);
            assertThat(get(reader, "/api/classes/" + eighth.getId() + "/books").getStatus()).isEqualTo(404);
            assertThat(get(reader, "/api/chapters/" + chapter.getId()).getStatus()).isEqualTo(404);
        }
        assertThat(ids(ana, "/api/quiz/quizzes")).doesNotContain(test.getId()).contains(open.getId());
        assertThat(send(ana, "POST", "/api/quiz/quizzes/" + test.getId() + "/attempts", null).getStatus()).isEqualTo(404);
        assertThat(ids(ana, "/api/quiz/assignments")).isEmpty();
        assertThat(ids(ana, "/api/student/announcements")).isEmpty();
        assertThat(ids(parent, "/api/parent/announcements")).isEmpty();
        assertThat(body(get(ana, "/api/quiz/attempts"), 200)).as("her paper").hasSize(1);
        assertThat(body(get(parent, "/api/parent/children"), 200)).as("still her daughter").hasSize(1);
    }

    @Test
    void aTestSomebodyIsWritingIsFinishedAfterItsClassWentInTheArchive() throws Exception {
        String start = "/api/quiz/quizzes/" + test.getId() + "/attempts";
        long writing = body(send(dan, "POST", start, null), 200).get("attemptId").asLong();

        archive(eighth);

        assertThat(body(send(dan, "POST", start, null), 200).get("attemptId").asLong()).as("back to it").isEqualTo(writing);
        assertThat(send(dan, "POST", "/api/quiz/attempts/" + writing + "/submit", null).getStatus()).isEqualTo(200);
        assertThat(send(dan, "POST", start, null).getStatus()).as("not a new one").isEqualTo(404);
    }

    @Test
    void itsTeachersReadTheGradebookAndNobodyChangesAnythingInTheClass() throws Exception {
        Map<String, Object> changes = changes();
        archive(eighth);

        for (User teacher : List.of(prof, full, grader, admin)) {
            JsonNode grades = body(get(teacher, "/api/admin/classes/" + eighth.getId() + "/grades"), 200);
            assertThat(grades.get("className").asString()).isEqualTo("8A " + stamp + " (" + year + ")");
            assertThat(grades.get("tests")).hasSize(1);
            assertThat(grades.get("students")).hasSize(2);
            JsonNode row = grades.get("students").get(0);
            assertThat(row.get("fullName").asString()).isEqualTo("Nume Ana");
            assertThat(row.get("grades").get(0).asDouble()).isEqualTo(7.75); // 3 points of 4
            assertThat(row.get("average").asDouble()).isEqualTo(7.75);
            assertThat(get(teacher, "/api/admin/classes/" + eighth.getId() + "/enrollments").getStatus()).isEqualTo(200);
            assertThat(get(teacher, "/api/admin/classes/" + eighth.getId() + "/grades.csv").getStatus()).isEqualTo(200);
        }
        assertThat(get(stranger, "/api/admin/classes/" + eighth.getId() + "/grades").getStatus()).isEqualTo(404);

        List<String> problems = new ArrayList<>();
        changes.forEach((call, change) -> {
            String method = call.substring(0, call.indexOf(' '));
            String path = call.substring(call.indexOf(' ') + 1);
            for (User who : List.of(prof, full, admin)) {
                MockHttpServletResponse answer = send(who, method, path, change);
                if (answer.getStatus() != 409 || !text(answer).contains("e în arhivă")) {
                    problems.add(call + " by " + who.getFullName() + ": " + answer.getStatus() + " " + text(answer));
                }
            }
            MockHttpServletResponse hidden = send(stranger, method, path, change);
            if (hidden.getStatus() != 404) {
                problems.add(call + " by a stranger: " + hidden.getStatus() + " " + text(hidden));
            }
        });
        assertThat(problems).isEmpty();
        assertThat(enrollmentRepository.findBySchoolClassId(eighth.getId())).hasSize(2);
    }

    /** "METHOD path" → body: every kind of change to the class or to something in it, one the server takes before the archive. */
    private Map<String, Object> changes() {
        Long id = eighth.getId();
        String soon = Instant.now().plus(3, ChronoUnit.DAYS).toString();
        User newcomer = active("nou", Role.STUDENT);
        Map<String, Object> changes = new LinkedHashMap<>();
        changes.put("POST /api/admin/classes/" + id + "/enrollments", Map.of("studentId", newcomer.getId()));
        changes.put("DELETE /api/admin/enrollments/" + anaIn8.getId(), Map.of());
        changes.put("POST /api/admin/classes/" + id + "/invites", Map.of("maxUses", 5));
        changes.put("POST /api/admin/classes/" + id + "/books", Map.of("title", "Manual"));
        changes.put("PUT /api/admin/books/" + book.getId(), Map.of("title", "Alt nume"));
        changes.put("POST /api/admin/books/" + book.getId() + "/chapters", Map.of("title", "Funcții"));
        changes.put("DELETE /api/admin/chapters/" + chapter.getId(), Map.of());
        changes.put("PUT /api/admin/classes/" + id + "/formula-sheet", List.of());
        changes.put("PUT /api/admin/classes/" + id + "/leaderboard", Map.of("enabled", true));
        changes.put("PUT /api/admin/classes/" + id + "/simulation-settings", Map.of("grading", "TEACHER", "perWeek", 1));
        changes.put("POST /api/admin/classes/" + id + "/announcements",
                Map.of("body", "Salut", "pinned", false, "visibleToParents", false, "sendEmail", false));
        changes.put("PUT /api/admin/assignments/" + homework.getId(), Map.of("dueAt", soon));
        changes.put("DELETE /api/admin/assignments/" + homework.getId(), Map.of());
        return changes;
    }

    @Test
    void aClassInTheArchiveGetsNoNewHomeworkLiveSessionOrPaper() throws Exception {
        archive(eighth);
        String soon = Instant.now().plus(3, ChronoUnit.DAYS).toString();
        Quiz mine = quiz("Al meu " + stamp, null, prof);

        for (User who : List.of(prof, admin)) {
            assertThat(send(who, "POST", "/api/admin/assignments",
                    Map.of("quizId", mine.getId(), "schoolClassId", eighth.getId(), "dueAt", soon)).getStatus()).isEqualTo(409);
            assertThat(send(who, "POST", "/api/admin/assignments/batch",
                    Map.of("quizId", mine.getId(), "schoolClassIds", List.of(eighth.getId()), "dueAt", soon)).getStatus()).isEqualTo(409);
            assertThat(send(who, "POST", "/api/admin/live",
                    Map.of("quizId", mine.getId(), "classId", eighth.getId())).getStatus()).isEqualTo(409);
            assertThat(send(who, "POST", "/api/admin/quizzes/" + mine.getId() + "/prints",
                    Map.of("classId", eighth.getId(), "variants", 2)).getStatus()).isEqualTo(409);
            assertThat(send(who, "POST", "/api/admin/quizzes",
                    Map.of("title", "Test nou", "schoolClassId", eighth.getId())).getStatus()).isEqualTo(409);
        }
        Instant now = Instant.now();
        assertThat(assignmentRepository.findIdsDueForReminder(now, now.plus(1, ChronoUnit.DAYS))).doesNotContain(homework.getId());
        restore(eighth);
        assertThat(assignmentRepository.findIdsDueForReminder(now, now.plus(1, ChronoUnit.DAYS))).contains(homework.getId());
    }

    @Test
    void onlyWhoeverManagesTheClassMovesItInAndOutOfTheArchive() throws Exception {
        for (String step : List.of("archive", "restore")) {
            String path = "/api/admin/classes/" + eighth.getId() + "/" + step;
            assertThat(send(grader, "POST", path, null).getStatus()).isEqualTo(404);
            assertThat(send(stranger, "POST", path, null).getStatus()).isEqualTo(404);
            assertThat(send(ana, "POST", path, null).getStatus()).isEqualTo(403);
            assertThat(send(full, "POST", path, null).getStatus()).isEqualTo(200);
        }
        assertThat(send(prof, "POST", "/api/admin/classes/" + eighth.getId() + "/restore", null).getStatus())
                .as("not in the archive").isEqualTo(409);
        // ...and the page knows it before anyone tries
        Map.of(prof, true, full, true, admin, true, grader, false).forEach((who, managed) ->
                assertThat(summary(who, eighth).get("managed").asBoolean()).as(who.getFullName()).isEqualTo(managed));
    }

    private JsonNode summary(User who, SchoolClass schoolClass) {
        for (JsonNode row : body(get(who, "/api/admin/classes/summary"), 200)) {
            if (row.get("classId").asLong() == schoolClass.getId()) {
                return row;
            }
        }
        throw new AssertionError(who.getFullName() + " does not see " + schoolClass.getName());
    }

    @Test
    void takenOutOfTheArchiveTheClassIsAsItWas() throws Exception {
        archive(eighth);

        JsonNode back = body(send(prof, "POST", "/api/admin/classes/" + eighth.getId() + "/restore", null), 200);

        assertThat(back.get("name").asString()).isEqualTo("8A " + stamp);
        assertThat(back.get("archivedAt").isNull()).isTrue();
        assertThat(ids(ana, "/api/classes")).containsExactly(eighth.getId());
        assertThat(ids(ana, "/api/quiz/assignments")).containsExactly(homework.getId());
        assertThat(ids(prof, "/api/admin/classes/archived")).isEmpty();
        assertThat(journal(eighth.getId())).containsExactly("CLASS_ARCHIVED", "CLASS_RESTORED");
    }

    @Test
    void itKeepsItsArchiveNameWhenAnotherClassHasTheOldOneByNow() throws Exception {
        archive(eighth);
        classOf("8A " + stamp, prof);

        assertThat(body(send(prof, "POST", "/api/admin/classes/" + eighth.getId() + "/restore", null), 200)
                .get("name").asString()).isEqualTo("8A " + stamp + " (" + year + ")");
        archive(eighth); // the name says its year already: nothing is added twice
        assertThat(classRepository.findById(eighth.getId()).orElseThrow().getName()).isEqualTo("8A " + stamp + " (" + year + ")");
    }

    @Test
    void aClassInTheArchiveIsRenamedAndDeletedLikeAnyOther() throws Exception {
        SchoolClass empty = classOf("7B " + stamp, prof);
        archive(empty);

        assertThat(body(send(prof, "PUT", "/api/admin/classes/" + empty.getId(), Map.of("name", "7B veche " + stamp)), 200)
                .get("name").asString()).isEqualTo("7B veche " + stamp);
        assertThat(send(stranger, "DELETE", "/api/admin/classes/" + empty.getId(), null).getStatus()).isEqualTo(404);
        assertThat(send(prof, "DELETE", "/api/admin/classes/" + empty.getId(), null).getStatus()).isEqualTo(204);
    }

    @Test
    void aTeacherNoLongerOpensTheirFormerStudentsPagesNorWritesToThem() throws Exception {
        Map<String, Object> to = Map.of("teacherId", prof.getId(), "otherId", ana.getId(), "studentId", ana.getId());
        long talk = body(send(prof, "POST", "/api/messages/conversations", to), 201).get("id").asLong();
        assertThat(message(ana, talk).getStatus()).isEqualTo(201);
        assertThat(get(prof, "/api/admin/students/" + ana.getId()).getStatus()).isEqualTo(200);

        archive(eighth);

        assertThat(get(prof, "/api/admin/students/" + ana.getId()).getStatus()).isEqualTo(404);
        assertThat(get(admin, "/api/admin/students/" + ana.getId()).getStatus()).isEqualTo(200);
        assertThat(ids(ana, "/api/messages/contacts")).isEmpty();
        assertThat(ids(prof, "/api/messages/contacts")).isEmpty();
        assertThat(body(get(ana, "/api/messages/conversations/" + talk + "/messages"), 200)).as("still read").hasSize(1);
        for (User who : List.of(ana, prof)) {
            MockHttpServletResponse refused = message(who, talk);
            assertThat(refused.getStatus()).isEqualTo(409);
            assertThat(text(refused)).contains("conversația se poate doar citi");
        }
        assertThat(send(prof, "POST", "/api/messages/conversations", to).getStatus()).isEqualTo(404);
    }

    // --- the tests of last year ---

    @Test
    void aTestOfLastYearsClassIsCopiedForThisYearsClassOfTheSameName() throws Exception {
        archive(eighth);
        String copy = "/api/admin/quizzes/" + test.getId() + "/copy";

        JsonNode waiting = body(send(prof, "POST", copy, null), 201);
        assertThat(waiting.get("schoolClassId").asLong()).as("no 8A this year").isEqualTo(eighth.getId());
        assertThat(waiting.get("classArchived").asBoolean()).isTrue();
        MockHttpServletResponse refused = send(prof, "POST", "/api/admin/quizzes/" + waiting.get("id").asLong() + "/publish", null);
        assertThat(refused.getStatus()).as("it would reach nobody").isEqualTo(409);
        assertThat(text(refused)).contains("Alege-i întâi altă clasă");

        SchoolClass now = classOf("8A " + stamp, prof);
        JsonNode ready = body(send(prof, "POST", copy, null), 201);
        assertThat(ready.get("schoolClassId").asLong()).isEqualTo(now.getId());
        assertThat(ready.get("classArchived").asBoolean()).isFalse();
        // the copy that waited goes there too, by hand; the test that was taken stays with its gradebook
        assertThat(body(update(waiting.get("id").asLong(), "Copia", now.getId()), 200).get("schoolClassId").asLong())
                .isEqualTo(now.getId());
        assertThat(update(test.getId(), "Teză", now.getId()).getStatus()).isEqualTo(409);
        assertThat(body(update(test.getId(), "Teză, alt titlu", eighth.getId()), 200).get("title").asString())
                .isEqualTo("Teză, alt titlu");
    }

    // --- the new school year ---

    @Test
    void theNewYearMovesEveryClassUpWithItsStudentsTeachersAndSettings() throws Exception {
        SchoolClass seventh = classOf("7A " + stamp, prof);
        SchoolClass sixth = classOf("6A " + stamp, prof);
        User eva = active("eva", Role.STUDENT);
        User gone = active("plecat", Role.STUDENT);
        enrollmentRepository.saveAndFlush(new Enrollment(eva, seventh));
        enrollmentRepository.saveAndFlush(new Enrollment(gone, seventh));
        jdbc.update("update users set erased_at = now() where id = ?", gone.getId());
        long school = jdbc.queryForObject("insert into schools (name) values (?) returning id", Long.class, "Școala " + stamp);
        jdbc.update("update school_classes set school_id = ?, leaderboard_enabled = true, simulation_grading = 'TEACHER',"
                + " simulations_per_week = 5, description = 'Matematică' where id = ?", school, seventh.getId());
        jdbc.update("insert into class_teachers (school_class_id, teacher_id, permission) values (?, ?, 'GRADE')",
                seventh.getId(), grader.getId());

        JsonNode opened = body(send(prof, "POST", "/api/admin/classes/school-year", moves(
                move(sixth, "7A " + stamp), move(seventh, " 8A " + stamp + " "), move(eighth, null))), 201);

        assertThat(opened).hasSize(2);
        long newSeventh = opened.get(0).get("id").asLong();
        long newEighth = opened.get(1).get("id").asLong();
        assertThat(opened.get(0).get("name").asString()).isEqualTo("7A " + stamp);
        assertThat(opened.get(1).get("name").asString()).isEqualTo("8A " + stamp);
        assertThat(ids(prof, "/api/classes")).containsExactly(newSeventh, newEighth);
        assertThat(ids(prof, "/api/admin/classes/archived")).containsExactly(sixth.getId(), seventh.getId(), eighth.getId());
        assertThat(jdbc.queryForList("select name from school_classes where id in (?, ?, ?) order by name", String.class,
                sixth.getId(), seventh.getId(), eighth.getId())).containsExactly("6A " + stamp + " (" + year + ")",
                "7A " + stamp + " (" + year + ")", "8A " + stamp + " (" + year + ")");

        // the class the students left and the one they are in now
        assertThat(ids(eva, "/api/classes")).containsExactly(newEighth);
        assertThat(ids(ana, "/api/classes")).as("eighth graders finished").isEmpty();
        assertThat(enrollmentRepository.findBySchoolClassIdFetchStudent(newEighth))
                .extracting(e -> e.getStudent().getId()).as("an erased account does not move up").containsExactly(eva.getId());
        assertThat(enrollmentRepository.findBySchoolClassId(seventh.getId())).as("the archive keeps its list").hasSize(2);
        Map<String, Object> next = jdbc.queryForMap("select teacher_id, school_id, leaderboard_enabled, simulation_grading,"
                + " simulations_per_week, description, archived_at from school_classes where id = ?", newEighth);
        assertThat(next).containsEntry("teacher_id", prof.getId()).containsEntry("school_id", school)
                .containsEntry("leaderboard_enabled", true).containsEntry("simulation_grading", "TEACHER")
                .containsEntry("description", "Matematică").containsEntry("archived_at", null);
        assertThat(((Number) next.get("simulations_per_week")).intValue()).isEqualTo(5);
        assertThat(ids(grader, "/api/classes")).as("co-teachers go along").containsExactly(newEighth);
        assertThat(jdbc.queryForObject("select permission from class_teachers where school_class_id = ? and teacher_id = ?",
                String.class, newEighth, grader.getId())).isEqualTo("GRADE");
        // a fresh start: no books, no homework, no grades
        assertThat(ids(prof, "/api/classes/" + newEighth + "/books")).isEmpty();
        assertThat(body(get(prof, "/api/admin/classes/" + newEighth + "/grades"), 200).get("tests")).isEmpty();
        assertThat(journal(newEighth)).containsExactly("CLASS_CREATED");
        assertThat(jdbc.queryForObject("select details from admin_audit_log where action = 'CLASS_CREATED' and entity_id = ?",
                String.class, newEighth)).isEqualTo("an școlar nou: 1 elev din „7A " + stamp + "”");
    }

    @Test
    void theNewYearIsAllOrNothing() throws Exception {
        SchoolClass seventh = classOf("7A " + stamp, prof);
        SchoolClass other = classOf("7B " + stamp, stranger);
        Map<String, Object> refused = new LinkedHashMap<>();
        refused.put("a name somebody has", moves(move(seventh, "8A " + stamp + " bis"), move(eighth, "7B " + stamp)));
        refused.put("the same new name twice", moves(move(seventh, "9A " + stamp), move(eighth, "9A " + stamp)));
        refused.put("the same class twice", moves(move(seventh, null), move(seventh, "8C " + stamp)));

        refused.forEach((why, moves) ->
                assertThat(send(prof, "POST", "/api/admin/classes/school-year", moves).getStatus()).as(why).isEqualTo(409));
        assertThat(send(prof, "POST", "/api/admin/classes/school-year", moves(move(seventh, "8A nou " + stamp), move(other, null)))
                .getStatus()).as("another teacher's class").isEqualTo(404);
        for (String name : List.of(" ", "x".repeat(121))) {
            assertThat(send(prof, "POST", "/api/admin/classes/school-year", moves(move(seventh, name))).getStatus()).isEqualTo(400);
        }
        assertThat(send(prof, "POST", "/api/admin/classes/school-year", moves()).getStatus()).isEqualTo(400);

        assertThat(ids(prof, "/api/classes")).containsExactly(seventh.getId(), eighth.getId());
        assertThat(ids(prof, "/api/admin/classes/archived")).isEmpty();
        assertThat(classRepository.findById(seventh.getId()).orElseThrow().getName()).isEqualTo("7A " + stamp);
    }

    // --- helpers ---

    private User active(String who, Role role) {
        User user = User.registerLocal(who + "." + stamp + "@scoala.ro", "Nume " + who, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return userRepository.save(user);
    }

    private SchoolClass classOf(String name, User teacher) {
        SchoolClass created = new SchoolClass(name, null);
        created.assignTeacher(teacher.getId());
        return classRepository.saveAndFlush(created);
    }

    private void coTeacher(User teacher, String permission) {
        jdbc.update("insert into class_teachers (school_class_id, teacher_id, permission) values (?, ?, ?)",
                eighth.getId(), teacher.getId(), permission);
    }

    /** A published test with one question worth 4 points. */
    private Quiz quiz(String title, SchoolClass forClass, User author) {
        Quiz quiz = new Quiz(title, null);
        quiz.assignToClass(forClass);
        quiz.ownedBy(author.getId());
        quiz.publish();
        Quiz saved = quizRepository.save(quiz);
        itemRepository.saveAndFlush(new QuizItem(saved, 0, QuizItemType.OPEN, "Calculează", 4, "Barem"));
        return saved;
    }

    private void archive(SchoolClass schoolClass) {
        assertThat(send(admin, "POST", "/api/admin/classes/" + schoolClass.getId() + "/archive", null).getStatus()).isEqualTo(200);
    }

    private void restore(SchoolClass schoolClass) {
        assertThat(send(admin, "POST", "/api/admin/classes/" + schoolClass.getId() + "/restore", null).getStatus()).isEqualTo(200);
    }

    private static Map<String, Object> move(SchoolClass from, String nextName) {
        Map<String, Object> move = new HashMap<>();
        move.put("classId", from.getId());
        move.put("nextName", nextName);
        return move;
    }

    @SafeVarargs
    private static Map<String, Object> moves(Map<String, Object>... moves) {
        return Map.of("classes", Arrays.asList(moves));
    }

    private MockHttpServletResponse update(Long quizId, String title, Long classId) {
        return send(prof, "PUT", "/api/admin/quizzes/" + quizId, Map.of("title", title, "schoolClassId", classId));
    }

    private MockHttpServletResponse message(User from, long conversation) {
        MockPart text = new MockPart("body", "Bună!".getBytes(StandardCharsets.UTF_8));
        text.getHeaders().setContentType(MediaType.TEXT_PLAIN);
        return perform(multipart("/api/messages/conversations/" + conversation + "/messages").part(text), from);
    }

    private List<String> journal(Long classId) {
        return jdbc.queryForList("select action from admin_audit_log where entity_id = ? and action like 'CLASS%' order by id",
                String.class, classId);
    }

    private static RequestPostProcessor as(User account) {
        return user(account.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + account.getRole().name()),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private MockHttpServletResponse get(User who, String path) {
        return send(who, "GET", path, null);
    }

    private MockHttpServletResponse send(User who, String method, String path, Object content) {
        MockHttpServletRequestBuilder call = request(HttpMethod.valueOf(method), path);
        if (content != null) {
            call.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(content));
        }
        return perform(call, who);
    }

    private MockHttpServletResponse perform(org.springframework.test.web.servlet.RequestBuilder call, User who) {
        try {
            return mockMvc.perform(((org.springframework.test.web.servlet.request.ConfigurableSmartRequestBuilder<?>) call)
                    .with(as(who)).with(csrf())).andReturn().getResponse();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String text(MockHttpServletResponse answer) {
        return new String(answer.getContentAsByteArray(), StandardCharsets.UTF_8);
    }

    private JsonNode body(MockHttpServletResponse answer, int status) {
        assertThat(answer.getStatus()).as(text(answer)).isEqualTo(status);
        return json.readTree(text(answer));
    }

    /** The ids of a list, in its order. */
    private List<Long> ids(User who, String path) {
        List<Long> ids = new ArrayList<>();
        body(get(who, path), 200).forEach(row -> ids.add(row.get(row.has("id") ? "id" : "assignmentId").asLong()));
        return ids;
    }
}
