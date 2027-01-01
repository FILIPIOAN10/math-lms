package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.push.PushSubscriptionService;
import ro.mathlms.recap.RecapExercise;
import ro.mathlms.recap.RecapExerciseRepository;
import ro.mathlms.recap.RecapReview;
import ro.mathlms.recap.RecapService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Nobody reaches another person's data by changing an id. One class has one of everything; then a teacher, a student
 * and a parent of another class call every endpoint their role may call (endpoint-permissions.txt) with that class's
 * ids, over real HTTP. Each answer must be 403 or 404; 400 fails too, since it says the request was refused for its
 * form before anybody asked whose it is. The owners then open the same addresses, so a refusal is never just a wrong
 * id. A new endpoint with an id is covered by itself, or fails here until its id or its body is known.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"app.ai.grading.enabled=true", "app.ai.grading.provider=fake", "app.auth.cookie-secure=false",
                "app.auth.two-factor.required-for-admin=false", "app.auth.two-factor.required-for-teacher=false"})
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class OwnershipTest {

    private static final String PASS = "parola-proprie-1";
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Path TABLE = Path.of("src/test/resources/endpoint-permissions.txt");

    /** Ids that belong to nobody, or whose check is somewhere else. */
    private static final Map<String, String> NOT_SOMEBODYS = new TreeMap<>(Map.of(
            "/api/en-chapters/", "the lessons, the same for everyone",
            "/api/admin/misconceptions/{id}", "the shared catalogue of typical mistakes",
            "/api/admin/recap/", "the shared textbook exercises",
            "/api/admin/quizzes/from-preset/", "the built-in presets",
            "/api/quiz/en-chapters/", "practice on a shared lesson, from the student's own tests",
            "/api/quiz/study-plan/steps/", "the student's own plan, on a shared lesson",
            "/api/calendar/feed/", "the secret link is the credential",
            "/api/auth/sessions/", "SessionLifecycleIntegrationTest"));

    private static final Pattern UPLOADS = Pattern.compile(
            "POST .*/(photo|messages|barem-reads)|PUT .*/(quiz-items/\\d+/image|audio)");

    private static final Pattern PRACTICE = Pattern.compile("/api/quiz/(practice|review|review/extra)/items/\\{itemId}/answer");

    @LocalServerPort private int port;
    @Autowired private UserRepository users;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private PushSubscriptionService pushSubscriptions; // PUSH_ENABLED is off: no endpoint makes one
    @Autowired private RecapExerciseRepository recapExercises; // they come from a zip made outside the app
    @Autowired private RecapService recapService;
    @Autowired private EnChapterRepository enChapters;

    /** The id for "{x}", by the path segment before it (or by its own name). */
    private final Map<String, String> ids = new HashMap<>();
    /** The parent's own conversation: they are not in the student's. */
    private final Map<String, String> parentIds = new HashMap<>();
    private final Map<String, ApiSeeder> owners = new HashMap<>();
    private final Map<String, ApiSeeder> strangers = new HashMap<>();
    private long classId;
    private long quizId;
    private long studentId;
    private long strangersClass;
    private long strangersQuiz;
    private long strangersStudent;

    @BeforeAll
    void oneClassWithOneOfEverythingAndPeopleFromAnother() throws IOException {
        ApiSeeder admin = account("admin", Role.ADMIN).seeder();
        Person teacher = account("profesor", Role.TEACHER);
        Person student = account("elev", Role.STUDENT);
        Person parent = account("parinte", Role.PARENT);
        Person otherTeacher = account("alt-profesor", Role.TEACHER);
        Person otherStudent = account("alt-elev", Role.STUDENT);
        Person otherParent = account("alt-parinte", Role.PARENT);
        classId = aClass(admin, "8A", teacher, student, parent);
        strangersClass = aClass(admin, "8B", otherTeacher, otherStudent, otherParent);
        owners.putAll(Map.of("TEACHER", teacher.seeder(), "STUDENT", student.seeder(), "PARENT", parent.seeder()));
        strangers.putAll(Map.of("TEACHER", otherTeacher.seeder(), "STUDENT", otherStudent.seeder(),
                "PARENT", otherParent.seeder()));
        studentId = student.id();
        strangersStudent = otherStudent.id();
        ApiSeeder prof = teacher.seeder();
        ApiSeeder elev = student.seeder();
        strangersQuiz = otherTeacher.seeder().createPublishedQuiz("Testul lor", strangersClass);

        // Content
        long bookId = prof.createBook(classId, "Culegere");
        long chapterId = prof.createChapter(bookId, "Fracții");
        long exerciseId = prof.createExercise(chapterId, "Calculează $1 + 1$.");
        long lesson = admin.createEnLesson("OWN1", "Capitol");

        // A graded paper with a wrong answer and a photo
        Path png = png();
        quizId = prof.createQuiz("Test 8A", classId, null, false, 2);
        long choice = prof.addEnChoice(quizId, 0, "Calculează $2 + 3$.", "5", "6", lesson);
        long open = prof.addOpen(quizId, 1, "Rezolvă ecuația $2x + 1 = 7$.", 5);
        prof.attachImage(open, png);
        prof.publish(quizId);
        long attemptId = elev.startAttempt(quizId);
        JsonNode options = prof.quiz(quizId).get("items").get(0).get("options");
        long wrong = options.valueStream().filter(o -> !o.get("correct").asBoolean()).findFirst().orElseThrow().get("id").asLong();
        elev.send("PUT", "/api/quiz/attempts/" + attemptId + "/responses/" + choice, Map.of("optionId", wrong));
        assertThat(elev.uploadAnswerPhoto(attemptId, open, png, "image/png").statusCode()).isLessThan(300);
        elev.submit(attemptId);
        assertThat(record(prof, "/api/admin/quiz/attempts/" + attemptId + "/responses/" + open + "/audio")).isEqualTo(204);
        prof.gradeAndFinalize(attemptId, open, 3);

        // The bank of a Simulare EN, and one handed in
        long bankId = prof.createQuiz("Banca 8A", classId, null, false, null);
        for (int k = 0; k < 6; k++) {
            prof.addChoice(bankId, k, "Grila " + k, "corect", "greșit", null);
            prof.addItem(bankId, Map.of("type", "NUMERIC", "position", 6 + k, "statement", "Calculul " + k,
                    "points", 5, "numericAnswer", "7"));
            prof.addOpen(bankId, 12 + k, "Problema " + k, 5);
        }
        prof.publish(bankId);
        long simulation = elev.startSimulation();
        elev.submit(simulation);

        long assignment = prof.assign(quizId, classId, Instant.now().plus(3, ChronoUnit.DAYS));
        long unseen = prof.createQuiz("Pentru teme", classId, null, false, null);
        prof.addEnChoice(unseen, 0, "Calculează $3 \\cdot 4$.", "12", "7", lesson);
        prof.publish(unseen);
        long differentiated = prof.differentiatedHomework("Teme", classId, lesson, Instant.now().plus(3, ChronoUnit.DAYS));
        JsonNode print = prof.print(quizId, classId);
        prof.shareReports(classId, LocalDate.now().minusDays(30), LocalDate.now());
        JsonNode live = prof.startLive(bankId, classId);
        elev.joinLive(live.get("code").asString());
        long announcement = prof.send("POST", "/api/admin/classes/" + classId + "/announcements",
                Map.of("body", "Mâine dăm test", "visibleToParents", true)).get("id").asLong();
        prof.classInvite(classId, 3);
        long invite = prof.send("GET", "/api/admin/classes/" + classId + "/invites", null).get(0).get("id").asLong();
        long enrollment = prof.send("GET", "/api/admin/classes/" + classId + "/enrollments", null).get(0).get("id").asLong();
        long snippet = prof.send("POST", "/api/admin/comment-snippets", Map.of("text", "Atenție la semne")).get("id").asLong();
        prof.send("POST", "/api/admin/quizzes/" + quizId + "/template", Map.of());
        long folder = prof.send("POST", "/api/admin/quiz-folders", Map.of("name", "Editura")).get("id").asLong();
        long template = prof.send("GET", "/api/admin/quizzes/templates", null).valueStream()
                .filter(t -> !t.get("builtIn").asBoolean()).findFirst().orElseThrow().get("id").asLong();
        long aiImport = prof.startAiImport(png);
        long quizBarem = JSON.readTree(files(prof, "POST", "/api/admin/quizzes/" + quizId + "/barem-reads").body()).get("id").asLong();

        long conversation = elev.askAbout(attemptId, open);
        long message = JSON.readTree(files(elev, "POST", "/api/messages/conversations/" + conversation + "/messages").body())
                .get("id").asLong();
        String imageName = imageOf(elev, conversation);
        long parentConversation = parent.seeder().send("POST", "/api/messages/conversations",
                Map.of("teacherId", teacher.id(), "studentId", studentId, "subject", "Despre note")).get("id").asLong();
        long parentMessage = JSON.readTree(files(parent.seeder(), "POST",
                "/api/messages/conversations/" + parentConversation + "/messages").body()).get("id").asLong();
        parentIds.putAll(Map.of("conversations", "" + parentConversation, "images", "" + parentConversation,
                "messages", "" + parentMessage, "name", imageOf(parent.seeder(), parentConversation)));
        long paperAttempt = prof.send("POST", "/api/admin/prints/" + print.get("printId").asLong() + "/scan",
                Map.of("studentId", studentId, "letter", "A")).get("attemptId").asLong();
        long questionBarem = JSON.readTree(files(prof, "POST", "/api/admin/barem-reads").body()).get("id").asLong();
        long formula = elev.send("POST", "/api/student/formula-sheet",
                Map.of("name", "Aria", "latex", "A = l^2", "slug", "aria")).get("id").asLong();
        long mistake = firstId(elev.send("GET", "/api/student/mistakes", null));
        long notification = firstId(elev.send("GET", "/api/notifications", null));
        long photo = firstPhoto(elev.send("GET", "/api/quiz/attempts/" + attemptId + "/result", null));

        RecapExercise exercise = new RecapExercise("own-" + classId, 1, 1, RecapExercise.AI_AGREED);
        exercise.write("Problema zilei, cu desen.", "Pașii.", null, null, List.of());
        exercise.pointToEnChapter(enChapters.findById(lesson).orElseThrow());
        exercise.review(RecapReview.APPROVED, null, Instant.now());
        recapService.attachImage(recapExercises.save(exercise).getId(),
                new MockMultipartFile("file", "desen.png", "image/png", Files.readAllBytes(png)));
        long dailyProblem = elev.send("GET", "/api/quiz/daily-problem", null).get("problem").get("id").asLong();

        pushSubscriptions.subscribe(student.email(), "https://fcm.googleapis.com/fcm/send/" + studentId, "cheie", "secret", "Chrome");
        long subscription = firstId(elev.send("GET", "/api/push/subscriptions", null));

        put("classes", classId);
        put("books", bookId);
        put("chapters", chapterId);
        put("exercises", exerciseId);
        put("quizzes", quizId);
        put("quiz-items", choice);
        put("items", open);
        put("responses", open);
        put("quiz-options", wrong);
        put("attempts", attemptId);
        put("simulations", simulation);
        put("students", studentId);
        put("children", studentId);
        put("consents", studentId);
        put("users", studentId);
        put("assignments", assignment);
        put("differentiated", differentiated);
        put("prints", print.get("printId").asLong());
        put("reports", parent.seeder().newestReport(studentId));
        put("live", live.get("sessionId").asLong());
        put("announcements", announcement);
        put("invite-links", invite);
        put("enrollments", enrollment);
        put("comment-snippets", snippet);
        put("quiz-folders", folder);
        put("corrections", choice);
        put("item-flags", choice);
        put("templates", template);
        put("from-template", template);
        put("ai-imports", aiImport);
        put("barem-reads", quizBarem);
        put("conversations", conversation);
        put("messages", message);
        put("images", conversation);
        put("formula-sheet", formula);
        put("drill", formula);
        put("mistakes", mistake);
        put("notifications", notification);
        put("photos", photo);
        put("teachers", teacher.id());
        put("pages", 1);
        put("pins", lesson);
        put("hints", 1);
        ids.put("variant", "A");
        ids.put("name", imageName);
        put("paper-attempt", paperAttempt);
        put("question-barem", questionBarem);
        put("subscriptions", subscription);
        put("daily-problem", dailyProblem);
        ids.put("paper", print.get("token").asString());
        ids.put("letter", "A");
    }

    @Test
    void aTeacherOfAnotherClassIsRefusedEverywhere() throws IOException {
        everyAddressIsRefusedTo("TEACHER");
    }

    @Test
    void aStudentOfAnotherClassIsRefusedEverywhere() throws IOException {
        everyAddressIsRefusedTo("STUDENT");
    }

    @Test
    void theParentOfAnotherChildIsRefusedEverywhere() throws IOException {
        everyAddressIsRefusedTo("PARENT");
    }

    /**
     * The same addresses, opened by the people they belong to: proof that the ids are real. Not the live event stream
     * (it never ends) nor the page a figure was cut from (only a question made by the AI import has one).
     */
    @Test
    void theOwnersOpenTheSameAddresses() throws IOException {
        List<String> problems = new ArrayList<>();
        for (String role : owners.keySet()) {
            for (String endpoint : endpointsWithAnIdFor(role)) {
                String path = address(role, endpoint.split(" ")[0]);
                if (endpoint.endsWith(" GET") && !endpoint.contains("/events ")
                        && !endpoint.contains("/figure-source ") && path != null) {
                    int status = call(owners.get(role), "GET", path);
                    if (status >= 300) {
                        problems.add(role + " " + endpoint + " -> " + status + " for its owner  " + path);
                    }
                }
            }
        }
        assertThat(problems).as("addresses the owners themselves cannot open").isEmpty();
    }

    /** Their own class or test in the address, somebody else's id inside the request. */
    @Test
    void anotherClasssIdsInsideARequestAreRefusedToo() {
        String soon = Instant.now().plus(2, ChronoUnit.DAYS).toString();
        long theirItem = Long.parseLong(ids.get("quiz-items"));
        long exercise = Long.parseLong(ids.get("exercises"));
        long chapter = Long.parseLong(ids.get("pins"));
        List<String> problems = new ArrayList<>();
        accepted(problems, "TEACHER", "POST", "/api/admin/quizzes", Map.of("title", "X", "schoolClassId", classId));
        accepted(problems, "TEACHER", "POST", "/api/admin/classes/" + strangersClass + "/enrollments", Map.of("studentId", studentId));
        accepted(problems, "TEACHER", "POST", "/api/admin/assignments",
                Map.of("quizId", quizId, "schoolClassId", strangersClass, "dueAt", soon));
        accepted(problems, "TEACHER", "POST", "/api/admin/assignments",
                Map.of("quizId", strangersQuiz, "schoolClassId", classId, "dueAt", soon));
        accepted(problems, "TEACHER", "POST", "/api/admin/assignments/batch",
                Map.of("quizId", strangersQuiz, "schoolClassIds", List.of(strangersClass, classId), "dueAt", soon));
        accepted(problems, "TEACHER", "POST", "/api/admin/assignments/for-students", Map.of("quizId", strangersQuiz,
                "schoolClassId", strangersClass, "studentIds", List.of(studentId), "dueAt", soon));
        accepted(problems, "TEACHER", "POST", "/api/admin/quizzes/" + strangersQuiz + "/publish-and-assign",
                Map.of("schoolClassId", strangersClass, "dueAt", soon, "earlierItemIds", List.of(theirItem)));
        accepted(problems, "TEACHER", "GET", "/api/admin/classes/" + strangersClass + "/earlier-questions?quizId=" + quizId, null);
        accepted(problems, "TEACHER", "POST", "/api/admin/classes/school-year",
                Map.of("classes", List.of(Map.of("classId", strangersClass), Map.of("classId", classId))));
        accepted(problems, "TEACHER", "POST", "/api/admin/consents/confirm", Map.of("answers",
                List.of(Map.of("studentId", strangersStudent, "answeredAt", soon), Map.of("studentId", studentId, "answeredAt", soon))));
        accepted(problems, "TEACHER", "POST", "/api/admin/consents/paper",
                Map.of("studentIds", List.of(strangersStudent, studentId), "ai", true));
        accepted(problems, "TEACHER", "PUT", "/api/admin/quiz-folders/tests", Map.of("quizIds", List.of(strangersQuiz, quizId)));
        accepted(problems, "TEACHER", "PUT", "/api/admin/quiz-folders/tests",
                Map.of("quizIds", List.of(strangersQuiz), "folderId", Long.valueOf(ids.get("quiz-folders"))));
        accepted(problems, "TEACHER", "POST", "/api/admin/live", Map.of("quizId", quizId, "classId", strangersClass));
        accepted(problems, "TEACHER", "POST", "/api/admin/live", Map.of("quizId", strangersQuiz, "classId", classId));
        accepted(problems, "TEACHER", "POST", "/api/admin/quizzes/" + strangersQuiz + "/prints", Map.of("classId", classId, "variants", 1));
        accepted(problems, "TEACHER", "POST", "/api/admin/quizzes/" + strangersQuiz + "/items/import", Map.of("itemIds", List.of(theirItem)));
        accepted(problems, "TEACHER", "PUT", "/api/admin/quizzes/" + strangersQuiz + "/barem",
                Map.of("items", List.of(Map.of("itemId", ids.get("items"), "barem", "schimbat"))));
        accepted(problems, "TEACHER", "PUT", "/api/admin/quizzes/" + strangersQuiz + "/en-chapters",
                Map.of("items", List.of(Map.of("itemId", theirItem, "enChapterId", chapter))));
        accepted(problems, "TEACHER", "POST", "/api/admin/chapters/" + ids.get("chapters") + "/quiz",
                Map.of("title", "X", "exerciseIds", List.of(exercise), "points", 5));
        accepted(problems, "TEACHER", "POST", "/api/messages/conversations", Map.of("otherId", studentId, "subject", "X"));
        accepted(problems, "STUDENT", "POST", "/api/messages/conversations",
                Map.of("attemptId", ids.get("attempts"), "itemId", ids.get("items"), "subject", "X"));
        accepted(problems, "STUDENT", "POST", "/api/messages/conversations", Map.of("teacherId", ids.get("teachers"), "subject", "X"));
        accepted(problems, "PARENT", "POST", "/api/messages/conversations",
                Map.of("teacherId", ids.get("teachers"), "studentId", studentId, "subject", "X"));
        assertThat(problems).as("requests with somebody else's id that went through").isEmpty();
    }

    /**
     * A refusal must not say what it hides: another teacher's chapter, sent as a tag, reads like one that does not
     * exist. It used to answer with the chapter's title and its class.
     */
    @Test
    void anotherTeachersChapterIsAMissingOneWhereverATestIsTagged() {
        ApiSeeder teacher = strangers.get("TEACHER");
        long draft = teacher.createQuiz("Ciorna lor", strangersClass, null, false, null);
        long question = teacher.addOpen(draft, 0, "Explică.", 5);
        Map<String, Object> test = Map.of("title", "Ciorna lor", "schoolClassId", strangersClass);
        Map<String, Object> item = Map.of("type", "OPEN", "position", 0, "statement", "Explică.", "points", 5);
        Map<String, Map<String, Object>> requests = Map.of(
                "POST /api/admin/quizzes", test,
                "PUT /api/admin/quizzes/" + draft, test,
                "POST /api/admin/quizzes/" + draft + "/items", item,
                "PUT /api/admin/quiz-items/" + question, item);
        requests.forEach((request, body) -> {
            assertThat(tagged(teacher, request, body, null).statusCode()).as(request + " untagged").isLessThan(300);
            for (String chapter : List.of(ids.get("chapters"), "999999999")) {
                HttpResponse<String> refused = tagged(teacher, request, body, chapter);
                assertThat(refused.statusCode()).as(request).isEqualTo(404);
                assertThat(refused.body()).as(request).isEqualTo("No Chapter with id " + chapter);
            }
        });
    }

    private static HttpResponse<String> tagged(ApiSeeder who, String request, Map<String, Object> body, String chapterId) {
        Map<String, Object> sent = new HashMap<>(body);
        sent.put("chapterId", chapterId == null ? null : Long.valueOf(chapterId));
        String[] address = request.split(" ");
        return who.raw(address[0], address[1], "application/json", JSON.writeValueAsBytes(sent));
    }

    /** Any 4xx is a refusal here: which one depends on what the request was for. */
    private void accepted(List<String> problems, String role, String method, String path, Map<String, ?> body) {
        HttpResponse<String> answer = strangers.get(role).raw(method, path, "application/json", JSON.writeValueAsBytes(body));
        if (answer.statusCode() < 400 || answer.statusCode() >= 500) {
            problems.add(role + " " + method + " " + path + " " + body + " -> " + answer.statusCode());
        }
    }

    private void everyAddressIsRefusedTo(String role) throws IOException {
        List<String> problems = new ArrayList<>();
        int asked = 0;
        for (String endpoint : endpointsWithAnIdFor(role)) {
            String[] parts = endpoint.split(" ");
            String path = address(role, parts[0]);
            if (path == null) {
                problems.add(endpoint + ": no id for it in " + getClass().getSimpleName());
                continue;
            }
            asked++;
            int status = call(strangers.get(role), parts[1], path);
            // Practice says 409 "not yours to practise yet", the same for a question that does not exist
            boolean practice = status == 409 && PRACTICE.matcher(parts[0]).matches();
            if (status != 403 && status != 404 && !practice) {
                problems.add(endpoint + " -> " + status + " for a stranger  " + path);
            }
        }
        assertThat(asked).isGreaterThan(20);
        assertThat(problems).as("addresses a " + role + " of another class is not refused").isEmpty();
    }

    private List<String> endpointsWithAnIdFor(String role) throws IOException {
        return Files.readAllLines(TABLE).stream()
                .filter(l -> !l.startsWith("#") && l.contains("{"))
                .map(l -> l.split(" \\| "))
                .filter(l -> List.of(l[1].strip().split(" ")).contains(role))
                .map(l -> l[0])
                .filter(e -> NOT_SOMEBODYS.keySet().stream().noneMatch(e::startsWith))
                .toList();
    }

    private String address(String role, String pattern) {
        if (pattern.startsWith("/api/admin/prints/attempts/")) {
            pattern = pattern.replace("{attemptId}", ids.get("paper-attempt")).replace("{itemId}", ids.get("quiz-items"));
        }
        if (PRACTICE.matcher(pattern).matches()) {
            pattern = pattern.replace("{itemId}", ids.get("quiz-items")); // the grilă: open questions are never practised
        }
        if (pattern.equals("/api/admin/barem-reads/{id}")) {
            pattern = pattern.replace("{id}", ids.get("question-barem"));
        }
        StringBuilder path = new StringBuilder();
        String before = "";
        for (String segment : pattern.substring(1).split("/")) {
            String value = segment;
            if (segment.startsWith("{")) {
                String name = segment.substring(1, segment.length() - 1);
                Map<String, String> own = role.equals("PARENT") ? parentIds : Map.of();
                value = own.getOrDefault(name, own.getOrDefault(before, ids.getOrDefault(name, ids.get(before))));
                if (value == null) {
                    return null;
                }
            } else {
                before = segment;
            }
            path.append('/').append(value);
        }
        return path.toString();
    }

    /** A request that would pass every check of its form: only whose the address is can refuse it. */
    private int call(ApiSeeder who, String method, String path) throws IOException {
        if (UPLOADS.matcher(method + " " + path).matches()) {
            return files(who, method, path).statusCode();
        }
        if (method.equals("GET")) {
            String query = path.endsWith("/reports") && path.contains("/classes/")
                    ? "?from=" + LocalDate.now().minusDays(30) + "&to=" + LocalDate.now() : "";
            return who.raw(method, path + query, "application/json", new byte[0]).statusCode();
        }
        Object body = anyBody();
        if (path.endsWith("/formula-sheet") && method.equals("PUT")) {
            body = List.of(1);
        } else if (path.endsWith("/shuffle")) {
            body = Map.of("items", true, "options", true);
        } else if (path.endsWith("/time")) {
            body = Map.of(ids.get("items"), 5);
        }
        String query = path.endsWith("/move") ? "?up=true" : "";
        return who.raw(method, path + query, "application/json", JSON.writeValueAsBytes(body)).statusCode();
    }

    /** The fields of the app's request bodies together (each reads its own); the ids in it are the stranger's own. */
    private Map<String, Object> anyBody() {
        Map<String, Object> body = new HashMap<>();
        for (String text : List.of("name", "title", "statement", "body", "text", "comment", "note", "subject", "description")) {
            body.put(text, "Al altcuiva");
        }
        String later = Instant.now().plus(5, ChronoUnit.DAYS).toString();
        body.putAll(Map.of("type", "OPEN", "position", 0, "points", 1, "version", 0, "dueAt", later, "count", 1));
        body.putAll(Map.of("classId", strangersClass, "schoolClassId", strangersClass, "studentId", strangersStudent,
                "studentIds", List.of(strangersStudent), "quizId", strangersQuiz, "enabled", true, "letter", "A"));
        body.putAll(Map.of("chapterIds", List.of(1), "exerciseIds", List.of(1), "itemIds", List.of(1), "itemId", 1,
                "optionId", 1, "percent", 25, "value", "7", "email", "cineva@scoala.ro", "permission", "FULL",
                "result", "CORRECT"));
        body.put("reason", "UNCLEAR");
        body.putAll(Map.of("agree", true, "guardian", true, "parentEmail", "cineva@mail.ro"));
        body.putAll(Map.of("from", LocalDate.now().minusDays(30).toString(), "to", LocalDate.now().toString(),
                "picks", List.of(Map.of("itemId", 1, "kind", "QUESTION", "id", 1)),
                "items", List.of(Map.of("itemId", 1, "type", "OPEN", "position", 0, "statement", "Ceva", "points", 1))));
        return body;
    }

    // --- helpers ---

    private record Person(long id, String email, ApiSeeder seeder) { }

    private Person account(String name, Role role) {
        String email = name + System.nanoTime() + "@scoala.ro";
        User user = User.registerLocal(email, name, passwordEncoder.encode(PASS), role);
        user.verifyEmail();
        user.approve(role);
        long id = users.save(user).getId();
        ApiSeeder seeder = new ApiSeeder("http://localhost:" + port);
        seeder.login(email, PASS);
        return new Person(id, email, seeder);
    }

    private static long aClass(ApiSeeder admin, String name, Person teacher, Person student, Person parent) {
        long id = admin.createClass(name);
        admin.giveClassTo(id, teacher.email());
        admin.enroll(id, student.email());
        admin.linkParent(student.email(), parent.email());
        return id;
    }

    private void put(String segment, long id) {
        ids.put(segment, String.valueOf(id));
    }

    private static String imageOf(ApiSeeder member, long conversation) {
        String messages = member.send("GET", "/api/messages/conversations/" + conversation + "/messages", null).toString();
        Matcher name = Pattern.compile("([\\w-]+\\.(?:png|jpg|jpeg))").matcher(messages);
        assertThat(name.find()).as(messages).isTrue();
        return name.group(1);
    }

    private static long firstId(JsonNode answer) {
        Matcher id = Pattern.compile("\"id\":(\\d+)").matcher(answer.toString());
        assertThat(id.find()).as(answer.toString()).isTrue();
        return Long.parseLong(id.group(1));
    }

    private static long firstPhoto(JsonNode result) {
        Matcher id = Pattern.compile("\"photoIds\":\\[(\\d+)").matcher(result.toString());
        assertThat(id.find()).as(result.toString()).isTrue();
        return Long.parseLong(id.group(1));
    }

    private static Path png() throws IOException {
        Path file = Files.createTempFile("own", ".png");
        java.awt.image.BufferedImage image = new java.awt.image.BufferedImage(60, 60, java.awt.image.BufferedImage.TYPE_INT_RGB);
        javax.imageio.ImageIO.write(image, "png", file.toFile());
        file.toFile().deleteOnExit();
        return file;
    }

    /** The smallest thing the app takes for a teacher's recording: the header of a WebM. */
    private static int record(ApiSeeder who, String path) {
        byte[] body = ("--parte\r\nContent-Disposition: form-data; name=\"file\"; filename=\"voce\"\r\n\r\n"
                + "\u001A\u0045\u00DF\u00A3webm\r\n--parte--\r\n").getBytes(StandardCharsets.ISO_8859_1);
        return who.raw("PUT", path, "multipart/form-data; boundary=parte", body).statusCode();
    }

    /** One picture under every name the app's uploads use, and the text parts "body" (a message) and "question" (a barem). */
    private static HttpResponse<String> files(ApiSeeder who, String method, String path) throws IOException {
        byte[] picture = Files.readAllBytes(png());
        java.io.ByteArrayOutputStream body = new java.io.ByteArrayOutputStream();
        for (String field : List.of("file", "files", "image", "images", "photo")) {
            body.write(("--parte\r\nContent-Disposition: form-data; name=\"" + field + "\"; filename=\"a.png\"\r\n"
                    + "Content-Type: image/png\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            body.write(picture);
            body.write("\r\n".getBytes(StandardCharsets.UTF_8));
        }
        body.write(("--parte\r\nContent-Disposition: form-data; name=\"question\"\r\nContent-Type: application/json\r\n\r\n"
                + "{\"statement\":\"Problema\",\"points\":5,\"parts\":[]}\r\n").getBytes(StandardCharsets.UTF_8));
        body.write("--parte\r\nContent-Disposition: form-data; name=\"body\"\r\n\r\nBună ziua\r\n--parte--\r\n"
                .getBytes(StandardCharsets.UTF_8));
        return who.raw(method, path, "multipart/form-data; boundary=parte", body.toByteArray());
    }
}
