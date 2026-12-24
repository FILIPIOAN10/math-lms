package ro.mathlms.enchapter;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEntry;
import ro.mathlms.audit.AuditEntryRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * V126: a lesson drawing reaches students only approved - by the automatic check when the lessons are imported, or by
 * the teacher who compared it with the book page. In place of any other one the lesson points at the page of the book.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class EnChapterDrawingsIntegrationTest {

    private static final byte[] PNG = java.util.Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private AuditEntryRepository auditRepository;
    @Autowired private JdbcTemplate jdbc;

    private User admin;
    private RequestPostProcessor teacher;
    private RequestPostProcessor colleague;
    private RequestPostProcessor student;
    private RequestPostProcessor parent;
    private String stamp;
    private final List<Long> created = new ArrayList<>();

    private static RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + u.getRole()),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        admin = userRepository.save(new User("prof." + stamp + "@scoala.ro", "Prof Desene", Role.ADMIN));
        teacher = as(admin);
        colleague = as(userRepository.save(new User("coleg." + stamp + "@scoala.ro", "Coleg", Role.TEACHER)));
        student = as(userRepository.save(new User("ana." + stamp + "@scoala.ro", "Ana", Role.STUDENT)));
        parent = as(userRepository.save(new User("maria." + stamp + "@scoala.ro", "Maria", Role.PARENT)));
    }

    /** The chapter list is shared by every test of the run; the photos, texts and drawings go with their chapter. */
    @AfterEach
    void removeChapters() {
        created.forEach(id -> jdbc.update("DELETE FROM en_chapters WHERE id = ?", id));
        created.clear();
    }

    private long chapter(String suffix, int position, boolean shown) {
        Long id = jdbc.queryForObject("INSERT INTO en_chapters (code, title, area, position, lesson_published) "
                        + "VALUES (?, ?, 'GEOMETRY', ?, ?) RETURNING id", Long.class,
                "D" + stamp.substring(stamp.length() - 6) + suffix, "Capitolul " + suffix, position, shown);
        created.add(id);
        return id;
    }

    private long photo(long chapterId, int position) {
        return jdbc.queryForObject("INSERT INTO en_chapter_photos (chapter_id, position, image_key) VALUES (?, ?, 'x.jpg') "
                + "RETURNING id", Long.class, chapterId, position);
    }

    private long drawing(long photoId, int number, String description, String status) {
        return jdbc.queryForObject("INSERT INTO en_photo_drawings (photo_id, number, description, png, status, decided_at) "
                        + "VALUES (?, ?, ?, ?, ?, CASE WHEN ? = 'REJECTED' THEN now() END) RETURNING id", Long.class,
                photoId, number, description, PNG, status, status);
    }

    private void text(long photoId, Integer bookPage, String markdown) {
        jdbc.update("INSERT INTO en_photo_lessons (photo_id, book_page, markdown) VALUES (?, ?, ?)", photoId, bookPage, markdown);
    }

    private static String link(String description, long drawing) {
        return "\n\n![" + description + "](desen:" + drawing + ")\n\n";
    }

    private String body(RequestBuilder request) throws Exception {
        return mockMvc.perform(request).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
    }

    private String lessonText(long chapterId, RequestPostProcessor who) throws Exception {
        return JsonPath.read(body(get("/api/en-chapters/" + chapterId + "/lesson").with(who)), "$.pages[0].markdown");
    }

    private int image(long chapterId, long drawing, RequestPostProcessor who) throws Exception {
        return mockMvc.perform(get("/api/en-chapters/" + chapterId + "/drawings/" + drawing).with(who))
                .andReturn().getResponse().getStatus();
    }

    private String decide(long chapterId, long drawing, String json, RequestPostProcessor who, int expected) throws Exception {
        return mockMvc.perform(put("/api/admin/en-chapters/" + chapterId + "/drawings/" + drawing).with(csrf()).with(who)
                        .contentType(MediaType.APPLICATION_JSON).content(json)).andExpect(status().is(expected))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    private String decide(long chapterId, long drawing, boolean approved) throws Exception {
        return decide(chapterId, drawing, "{\"approved\":" + approved + "}", teacher, 200);
    }

    private Map<String, Object> row(long drawing) {
        return jdbc.queryForMap("SELECT status, decided_by, decided_at FROM en_photo_drawings WHERE id = ?", drawing);
    }

    @Test
    void aStudentGetsOnlyApprovedDrawingsInTheTextAndAtTheImageAddress() throws Exception {
        long id = chapter("A", 990, true);
        long photo = photo(id, 1);
        long approved = drawing(photo, 1, "Triunghiul ABC", "APPROVED");
        long pending = drawing(photo, 2, "Cercul de rază $r$.", "PENDING");
        long rejected = drawing(photo, 3, "", "REJECTED");
        text(photo, 40, "Avem:" + link("Triunghiul ABC", approved) + "Apoi:" + link("Cercul de rază $r$.", pending)
                + link("Figură", rejected) + "Gata.");

        for (RequestPostProcessor reader : List.of(student, parent, colleague)) {
            String text = lessonText(id, reader);
            assertThat(text).contains("![Triunghiul ABC](desen:" + approved + ")", "Avem:", "Apoi:", "Gata.")
                    .contains("*(Cercul de rază $r$: o vezi pe pagina din carte.)*")
                    .contains("*(O figură: o vezi pe pagina din carte.)*")
                    .doesNotContain("desen:" + pending + ")", "desen:" + rejected + ")");
            assertThat(image(id, approved, reader)).isEqualTo(200);
            assertThat(image(id, pending, reader)).isEqualTo(404);
            assertThat(image(id, rejected, reader)).isEqualTo(404);
        }
    }

    @Test
    void theTeacherReadsTheLessonAsStudentsWillAndOpensAnyDrawing() throws Exception {
        long id = chapter("B", 990, false);
        long photo = photo(id, 1);
        long pending = drawing(photo, 1, "Triunghiul ABC", "PENDING");
        long rejected = drawing(photo, 2, "Pătratul MNPQ", "REJECTED");
        text(photo, 40, link("Triunghiul ABC", pending) + link("Pătratul MNPQ", rejected));

        assertThat(lessonText(id, teacher)).doesNotContain("desen:").contains("Triunghiul ABC: o vezi pe pagina din carte.");
        assertThat(image(id, pending, teacher)).isEqualTo(200);
        assertThat(image(id, rejected, teacher)).isEqualTo(200);

        String lesson = "$.pendingDrawings";
        assertThat((Integer) JsonPath.read(body(get("/api/en-chapters/" + id + "/lesson").with(teacher)), lesson)).isEqualTo(1);
        // Drawings left to look at do not hold the lesson back: students read the reference to the book page meanwhile.
        mockMvc.perform(put("/api/admin/en-chapters/" + id + "/lesson").with(csrf()).with(teacher)
                .contentType(MediaType.APPLICATION_JSON).content("{\"published\":true}")).andExpect(status().isNoContent());
        assertThat((Integer) JsonPath.read(body(get("/api/en-chapters/" + id + "/lesson").with(student)), lesson)).isZero();
    }

    @Test
    void aDecisionShowsAtOnceWithNothingPublishedAgain() throws Exception {
        long id = chapter("C", 990, true);
        long photo = photo(id, 1);
        long drawing = drawing(photo, 2, "Triunghiul ABC", "PENDING");
        text(photo, 144, link("Triunghiul ABC", drawing));

        Map<String, Object> answer = JsonPath.read(decide(id, drawing, true), "$");
        assertThat(answer).containsEntry("id", (int) drawing).containsEntry("status", "APPROVED")
                .containsEntry("decidedBy", "Prof Desene").containsEntry("bookPage", 144);
        assertThat(lessonText(id, student)).contains("![Triunghiul ABC](desen:" + drawing + ")");
        assertThat(image(id, drawing, student)).isEqualTo(200);
        assertThat(row(drawing)).containsEntry("status", "APPROVED").containsEntry("decided_by", admin.getId());
        assertThat(row(drawing).get("decided_at")).isNotNull();

        decide(id, drawing, false);  // the teacher changes their mind
        assertThat(lessonText(id, student)).doesNotContain("desen:").contains("o vezi pe pagina din carte");
        assertThat(image(id, drawing, student)).isEqualTo(404);
        assertThat(row(drawing)).containsEntry("status", "REJECTED");

        List<AuditEntry> journal = auditRepository.findAll().stream()
                .filter(e -> e.getAction().name().startsWith("EN_DRAWING") && e.getEntityId() == id)
                .sorted(Comparator.comparing(AuditEntry::getId)).toList();
        assertThat(journal).extracting(AuditEntry::getAction)
                .containsExactly(AuditAction.EN_DRAWING_APPROVED, AuditAction.EN_DRAWING_REJECTED);
        assertThat(journal.getFirst().getLabel()).endsWith("· Capitolul C");
        assertThat(journal.getFirst().getDetails()).isEqualTo("Pagina 144 din carte, figura 2: Triunghiul ABC");
    }

    @Test
    void onlyTheAdminSeesTheListAndDecides() throws Exception {
        long id = chapter("E", 990, true);
        long photo = photo(id, 1);
        long drawing = drawing(photo, 1, "Triunghiul ABC", "PENDING");

        for (RequestPostProcessor other : List.of(student, parent, colleague)) {
            mockMvc.perform(get("/api/admin/en-chapters/drawings").with(other)).andExpect(status().isForbidden());
            decide(id, drawing, "{\"approved\":true}", other, 403);
        }
        assertThat(row(drawing)).containsEntry("status", "PENDING").containsEntry("decided_by", null);
    }

    @Test
    void theListHasEveryDrawingByChapterInBookOrder() throws Exception {
        long later = chapter("G", 992, false);
        long first = chapter("F", 995, false);
        // Algebra comes first on every list, also a chapter of it added after the geometry ones (A12, A13…).
        jdbc.update("UPDATE en_chapters SET area = 'ALGEBRA' WHERE id = ?", first);
        long secondPage = photo(first, 2);
        long firstPage = photo(first, 1);
        text(firstPage, 143, "x");  // the second page has no text yet, so no page number either
        long last = drawing(secondPage, 1, "Al treilea", "PENDING");
        long second = drawing(firstPage, 2, "Al doilea", "APPROVED");
        long start = drawing(firstPage, 1, "Primul", "PENDING");
        long other = drawing(photo(later, 1), 1, "Din alt capitol", "PENDING");
        chapter("H", 993, false);  // no drawings: not in the list
        decide(first, start, false);

        List<Map<String, Object>> chapters = JsonPath.read(body(get("/api/admin/en-chapters/drawings").with(teacher)), "$");
        List<Map<String, Object>> mine = chapters.stream()
                .filter(c -> created.contains(((Number) c.get("chapterId")).longValue())).toList();
        assertThat(mine).extracting(c -> ((Number) c.get("chapterId")).longValue()).containsExactly(first, later);
        assertThat(mine.getFirst().get("title")).isEqualTo("Capitolul F");

        List<Map<String, Object>> drawings = JsonPath.read(mine, "$[0].drawings");
        assertThat(drawings).extracting(d -> ((Number) d.get("id")).longValue()).containsExactly(start, second, last);
        assertThat(drawings.getFirst()).containsEntry("photoId", (int) firstPage).containsEntry("page", 1)
                .containsEntry("bookPage", 143).containsEntry("number", 1).containsEntry("description", "Primul")
                .containsEntry("status", "REJECTED").containsEntry("decidedBy", "Prof Desene");
        assertThat(drawings.getFirst().get("decidedAt")).isNotNull();
        assertThat(drawings.get(1)).containsEntry("status", "APPROVED").containsEntry("decidedBy", null)
                .containsEntry("decidedAt", null);
        assertThat(drawings.get(2)).containsEntry("bookPage", null);
        assertThat((List<?>) JsonPath.read(mine, "$[1].drawings[*].id")).hasToString("[" + other + "]");
    }

    @Test
    void aDrawingIsDecidedOnlyThroughItsOwnChapterAndWithAnAnswer() throws Exception {
        long id = chapter("I", 990, false);
        long elsewhere = chapter("J", 990, false);
        long drawing = drawing(photo(id, 1), 1, "Triunghiul ABC", "PENDING");

        decide(elsewhere, drawing, "{\"approved\":true}", teacher, 404);
        decide(id, 999_999_999L, "{\"approved\":true}", teacher, 404);
        decide(999_999_999L, drawing, "{\"approved\":true}", teacher, 404);
        decide(id, drawing, "{}", teacher, 400);
        assertThat(row(drawing)).containsEntry("status", "PENDING");
    }

    @Test
    void v126LeavesTheDrawingsAlreadyThereForTheTeacherAndKeepsADecisionWithoutItsAccount() {
        long photo = photo(chapter("K", 990, false), 1);
        Long old = jdbc.queryForObject("INSERT INTO en_photo_drawings (photo_id, number, png) VALUES (?, 1, ?) RETURNING id",
                Long.class, photo, PNG);
        assertThat(row(old)).containsEntry("status", "PENDING").containsEntry("decided_at", null);

        User gone = userRepository.save(new User("pleaca." + stamp + "@scoala.ro", "Pleacă", Role.ADMIN));
        jdbc.update("UPDATE en_photo_drawings SET status = 'REJECTED', decided_by = ?, decided_at = now() WHERE id = ?",
                gone.getId(), old);
        jdbc.update("DELETE FROM users WHERE id = ?", gone.getId());
        assertThat(row(old)).containsEntry("status", "REJECTED").containsEntry("decided_by", null);
        assertThat(row(old).get("decided_at")).isNotNull();

        // The check only accepts or leaves for later: a rejection always comes from a person.
        assertThatThrownBy(() -> jdbc.update("UPDATE en_photo_drawings SET decided_at = NULL WHERE id = ?", old))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("UPDATE en_photo_drawings SET status = 'altceva' WHERE id = ?", old))
                .isInstanceOf(DataIntegrityViolationException.class);
        // Pending again after a decision: the import changed the picture (tutor/src/tutor/lesson_pages.py).
        jdbc.update("UPDATE en_photo_drawings SET status = 'PENDING' WHERE id = ?", old);
        assertThat(row(old).get("decided_at")).isNotNull();
    }
}
