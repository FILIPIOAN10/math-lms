package ro.mathlms.e2e;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.IntConsumer;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A whole class at the same moment, over HTTP, against a stack that is already up (docs/testing/load.md): everybody
 * starts, answers and hands in a test at once, then plays a live session. What it holds the app to: no request fails,
 * no answer is lost or given to somebody else, and nobody waits long. The times are printed as a table at the end.
 */
@Tag("load")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class ClassLoadTest {

    private static final int STUDENTS = Integer.getInteger("load.students", 30); // deploy/load-seed.sql has 40
    /** 95 of 100 requests of a kind are answered within this. */
    private static final int MAX_MS = Integer.getInteger("load.maxMs", 3_000);
    /** A photo is decoded and drawn again by the server (about 0.4 s of processor each), so 30 at once queue up. */
    private static final int MAX_PHOTO_MS = Integer.getInteger("load.maxPhotoMs", 10_000);
    private static final int QUESTIONS = 10;
    private static final int LIVE_QUESTIONS = 3;
    private static final int POINTS = 5; // ApiSeeder.addChoice

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Map<String, Queue<Long>> TIMES = new ConcurrentHashMap<>();
    private static final List<String> LINES = Collections.synchronizedList(new ArrayList<>());
    private static final List<ApiSeeder> students = new ArrayList<>();
    private static ApiSeeder teacher;
    private static long classId;
    private static final String RUN = Long.toString(System.currentTimeMillis() % 1_000_000);

    @BeforeAll
    static void theClassSignsInEachFromHome() {
        teacher = new ApiSeeder(E2eBase.API_URL, "203.0.113.200");
        teacher.login(E2eBase.ADMIN, E2eBase.PASSWORD);
        classId = teacher.createClass("E2E incarcare " + RUN);
        for (int i = 0; i < STUDENTS; i++) {
            teacher.enroll(classId, email(i));
            students.add(new ApiSeeder(E2eBase.API_URL, "203.0.113." + (i + 1)));
        }
        together("conectare", i -> {
            call("conectare", students.get(i), "POST", "/api/auth/login",
                    Map.of("email", email(i), "password", E2eBase.PASSWORD));
            call("cine sunt", students.get(i), "GET", "/api/auth/me", null); // a student's first page; it also brings the XSRF-TOKEN cookie
        });
    }

    @AfterAll
    static void printTheTimes() {
        System.out.printf("%nLOAD %d elevi deodata, %s%n", STUDENTS, E2eBase.API_URL);
        System.out.printf("LOAD %-28s %6s %8s %8s %8s%n", "ce", "cereri", "mediana", "p95", "maxim");
        TIMES.keySet().stream().sorted().forEach(what -> System.out.printf("LOAD %-28s %6d %5d ms %5d ms %5d ms%n",
                what, TIMES.get(what).size(), percentile(what, 50), percentile(what, 95), percentile(what, 100)));
        LINES.forEach(line -> System.out.println("LOAD " + line));
    }

    @Test
    @Order(1)
    void everybodyStartsAnswersAndHandsInAtTheSameMoment() throws Exception {
        long quizId = teacher.createQuiz("E2E incarcare " + RUN, classId, 50, false, 1);
        for (int q = 0; q < QUESTIONS; q++) {
            teacher.addChoice(quizId, q, "Întrebarea " + q, "corect", "gresit", null);
        }
        long open = teacher.addOpen(quizId, QUESTIONS, "Problema cu rezolvare", 10);
        teacher.publish(quizId);
        Path photo = phonePhoto();

        JsonNode[] started = new JsonNode[STUDENTS];
        together("incep testul", i -> started[i] = call("incepe testul", students.get(i), "POST",
                "/api/quiz/quizzes/" + quizId + "/attempts", Map.of()));
        together("raspund", i -> {
            for (JsonNode item : started[i].get("quiz").get("items")) {
                if (item.get("type").asString().equals("SINGLE_CHOICE")) {
                    call("un raspuns", students.get(i), "PUT", attempt(started[i]) + "/responses/" + item.get("id").asLong(),
                            Map.of("optionId", option(item, right(i, item) ? "corect" : "gresit")));
                }
            }
        });
        together("trimit poza", i -> {
            long from = System.nanoTime();
            HttpResponse<String> sent = students.get(i)
                    .uploadAnswerPhoto(started[i].get("attemptId").asLong(), open, photo, "image/jpeg");
            took("poza rezolvarii", from);
            assertThat(sent.statusCode()).as(sent.body()).isEqualTo(200);
        });

        JsonNode[] handedIn = new JsonNode[STUDENTS];
        together("predau", i -> handedIn[i] = call("predarea", students.get(i), "POST", attempt(started[i]) + "/submit",
                Map.of(), "Idempotency-Key", UUID.randomUUID().toString()));

        for (int i = 0; i < STUDENTS; i++) {
            int rights = 0;
            for (JsonNode item : started[i].get("quiz").get("items")) {
                rights += item.get("type").asString().equals("SINGLE_CHOICE") && right(i, item) ? 1 : 0;
            }
            assertThat(handedIn[i].get("autoScore").asInt()).as("points of student " + i).isEqualTo(rights * POINTS);
            assertThat(handedIn[i].get("status").asString()).isEqualTo("SUBMITTED");
        }
        together("vad rezultatul", i -> call("rezultatul", students.get(i), "GET", attempt(started[i]) + "/result", null));
        nobodyWaitedLong(MAX_MS, "incepe testul", "un raspuns", "predarea", "rezultatul");
        nobodyWaitedLong(MAX_PHOTO_MS, "poza rezolvarii");
    }

    @Test
    @Order(2)
    void aWholeClassPlaysALiveSession() throws Exception {
        long quizId = teacher.createQuiz("E2E incarcare live " + RUN, classId, null, false, null);
        for (int q = 0; q < LIVE_QUESTIONS; q++) {
            teacher.addChoice(quizId, q, "Live " + q, "corect", "gresit", null);
        }
        teacher.publish(quizId);
        JsonNode live = teacher.startLive(quizId, classId);
        long id = live.get("sessionId").asLong();

        List<Phone> phones = new ArrayList<>(Collections.nCopies(STUDENTS, null));
        try {
            together("intra in sesiune", i -> {
                call("intrarea cu codul", students.get(i), "POST", "/api/live/join", Map.of("code", live.get("code").asString()));
                phones.set(i, new Phone(students.get(i), id));
            });
            assertThat(state(id).get("joined")).hasSize(STUDENTS);

            for (int q = 0; q < LIVE_QUESTIONS; q++) {
                int question = q;
                long shown = System.nanoTime();
                call("urmatoarea (profesor)", teacher, "POST", "/api/admin/live/" + id + "/next", Map.of());
                together("raspund live", i -> {
                    phones.get(i).waitFor("QUESTION", question);
                    took("intrebarea ajunge la elev", shown);
                    JsonNode item = call("starea pe telefon", students.get(i), "GET", "/api/live/" + id + "/state", null)
                            .get("question");
                    JsonNode taken = call("raspunsul live", students.get(i), "POST", "/api/live/" + id + "/answer",
                            Map.of("itemId", item.get("id").asLong(), "optionId",
                                    option(item, (i + question) % 3 == 0 ? "gresit" : "corect")));
                    assertThat(taken.get("accepted").asBoolean()).isTrue();
                    phones.get(i).waitFor("REVEAL", question); // comes by itself after the last answer
                });
                JsonNode reveal = state(id).get("reveal");
                assertThat(reveal.get("answered").asInt()).isEqualTo(STUDENTS);
                assertThat(reveal.get("correct").asInt())
                        .isEqualTo((int) IntStream.range(0, STUDENTS).filter(i -> (i + question) % 3 != 0).count());
            }
            JsonNode report = call("incheierea (profesor)", teacher, "POST", "/api/admin/live/" + id + "/end", Map.of());
            assertThat(report.get("students")).hasSize(STUDENTS)
                    .allSatisfy(s -> assertThat(s.get("answered").asInt()).isEqualTo(LIVE_QUESTIONS));
        } finally {
            phones.stream().filter(java.util.Objects::nonNull).forEach(Phone::close);
        }
        nobodyWaitedLong(MAX_MS, "intrarea cu codul", "intrebarea ajunge la elev", "starea pe telefon", "raspunsul live");
    }

    /**
     * Not a pass mark but a measurement: at school everybody shares one address, and the sign-in limit counts per
     * address. A refusal must say when to come back; how many are refused is printed (docs/testing/load.md).
     */
    @Test
    @Order(3)
    void theClassSignsInFromTheSchoolsOneAddress() {
        String school = "198.51.100." + (1 + new Random().nextInt(250));
        Queue<Integer> statuses = new ConcurrentLinkedQueue<>();
        together("conectare de la scoala", i -> {
            HttpResponse<String> answer = new ApiSeeder(E2eBase.API_URL, school).raw("POST", "/api/auth/login",
                    "application/json", bytes(Map.of("email", email(i), "password", E2eBase.PASSWORD)));
            statuses.add(answer.statusCode());
            if (answer.statusCode() != 200) {
                assertThat(answer.statusCode()).as(answer.body()).isEqualTo(429);
                assertThat(answer.headers().firstValue("Retry-After")).isPresent();
            }
        });
        // The access cookie lasts 15 minutes: a class that came in together renews it together too
        Queue<Integer> renewals = new ConcurrentLinkedQueue<>();
        together("reinnoire de la scoala", i -> renewals.add(students.get(i)
                .raw("POST", "/api/auth/refresh", "application/json", new byte[0], "X-Forwarded-For", school).statusCode()));
        LINES.add("de la aceeasi adresa: conectati " + count(statuses, 200) + " din " + STUDENTS
                + ", sesiuni reinnoite " + count(renewals, 200) + " din " + STUDENTS + " (restul: \"prea multe cereri\")");
        assertThat(count(statuses, 200)).isPositive();
        assertThat(renewals).allMatch(status -> status == 200 || status == 429);
    }

    // --- the class ---

    private static String email(int i) {
        return "e2e.load." + (i + 1) + "@mathlms.test";
    }

    /** Every student does it, all let go at the same moment; whatever failed is told together. */
    private static void together(String what, IntConsumer action) {
        CountDownLatch ready = new CountDownLatch(STUDENTS);
        CountDownLatch go = new CountDownLatch(1);
        List<String> failures = new ArrayList<>();
        try (ExecutorService threads = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Future<?>> all = new ArrayList<>();
            for (int i = 0; i < STUDENTS; i++) {
                int student = i;
                all.add(threads.submit(() -> {
                    ready.countDown();
                    go.await();
                    action.accept(student);
                    return null;
                }));
            }
            ready.await();
            go.countDown();
            for (Future<?> one : all) {
                try {
                    one.get();
                } catch (java.util.concurrent.ExecutionException e) {
                    failures.add(e.getCause().getMessage());
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
        assertThat(failures).as(what + ": " + failures.size() + " din " + STUDENTS + " n-au reusit").isEmpty();
    }

    private static JsonNode call(String what, ApiSeeder who, String method, String path, Object body, String... headers) {
        long from = System.nanoTime();
        HttpResponse<String> answer = who.raw(method, path, "application/json", body == null ? new byte[0] : bytes(body), headers);
        took(what, from);
        if (answer.statusCode() >= 300) {
            throw new IllegalStateException(method + " " + path + " -> " + answer.statusCode() + " " + answer.body());
        }
        return answer.body().isBlank() ? JSON.nullNode() : JSON.readTree(answer.body());
    }

    private static byte[] bytes(Object body) {
        return JSON.writeValueAsString(body).getBytes(StandardCharsets.UTF_8);
    }

    // --- the test's questions ---

    private static String attempt(JsonNode started) {
        return "/api/quiz/attempts/" + started.get("attemptId").asLong();
    }

    /** Each student has their own pattern of right answers, so a mixed-up answer changes somebody's points. */
    private static boolean right(int student, JsonNode item) {
        int question = Integer.parseInt(item.get("statement").asString().replace("Întrebarea ", ""));
        return (student >> (question % 5) & 1) == (question < 5 ? 1 : 0) || question == student % QUESTIONS;
    }

    private static long option(JsonNode item, String text) {
        for (JsonNode option : item.get("options")) {
            if (option.get("text").asString().equals(text)) {
                return option.get("id").asLong();
            }
        }
        throw new IllegalStateException("No option " + text + " in " + item);
    }

    private static JsonNode state(long liveId) {
        return teacher.send("GET", "/api/admin/live/" + liveId + "/state", null);
    }

    /** A page of handwriting as the app sends it: at most 1800 px (lib/image.ts), about 1 MB. */
    private static Path phonePhoto() throws Exception {
        BufferedImage page = new BufferedImage(1350, 1800, BufferedImage.TYPE_INT_RGB);
        Random grain = new Random(7);
        for (int y = 0; y < page.getHeight(); y++) {
            for (int x = 0; x < page.getWidth(); x++) {
                int light = 205 + grain.nextInt(40);
                page.setRGB(x, y, new Color(light, light, light - 10).getRGB());
            }
        }
        Graphics2D ink = page.createGraphics();
        ink.setColor(new Color(30, 40, 120));
        ink.setFont(new Font(Font.SERIF, Font.ITALIC, 48));
        for (int line = 1; line < 24; line++) {
            ink.drawString("x = " + line + ", deci 2x + 3 = " + (2 * line + 3), 90, line * 72);
        }
        ink.dispose();
        Path file = Files.createTempFile("e2e-load", ".jpg");
        ImageIO.write(page, "jpg", file.toFile());
        file.toFile().deleteOnExit();
        LINES.add("poza trimisa: " + Files.size(file) / 1024 + " KB");
        return file;
    }

    /** A student's phone in a live session: listens to its event stream and keeps the phases it was told. */
    private static final class Phone {
        private final BlockingQueue<String> heard = new LinkedBlockingQueue<>();
        private final Stream<String> lines;

        Phone(ApiSeeder student, long sessionId) {
            lines = student.events("/api/live/" + sessionId + "/events");
            Thread.startVirtualThread(() -> {
                try {
                    lines.filter(line -> line.startsWith("data:") && line.contains("phase")).forEach(heard::add);
                } catch (RuntimeException closed) {
                    // the stream was closed at the end of the test
                }
            });
        }

        void waitFor(String phase, int question) {
            try {
                String told;
                do {
                    told = heard.poll(20, TimeUnit.SECONDS);
                    if (told == null) {
                        throw new IllegalStateException("The phone never heard of " + phase + " " + question);
                    }
                } while (!told.contains("\"" + phase + "\"") || !told.contains("\"index\":" + question));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(e);
            }
        }

        void close() {
            lines.close();
        }
    }

    // --- the times ---

    private static void took(String what, long from) {
        TIMES.computeIfAbsent(what, w -> new ConcurrentLinkedQueue<>()).add((System.nanoTime() - from) / 1_000_000);
    }

    private static long percentile(String what, int percent) {
        List<Long> sorted = TIMES.get(what).stream().sorted().toList();
        return sorted.get((int) Math.ceil(percent / 100.0 * sorted.size()) - 1);
    }

    private static void nobodyWaitedLong(int maxMs, String... kinds) {
        assertThat(kinds).allSatisfy(what -> assertThat(percentile(what, 95)).as("p95 ms: " + what).isLessThanOrEqualTo(maxMs));
    }

    private static long count(Queue<Integer> statuses, int wanted) {
        return statuses.stream().filter(s -> s == wanted).count();
    }
}
