package ro.mathlms.formulas;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.formulas.FormulaDtos.AddRequest;
import ro.mathlms.formulas.FormulaDtos.EntryDto;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Fișa mea de formule (6.5) on real Postgres: the lesson sync, saving, own formulas, „Repetă”, the class sheet. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class FormulaSheetIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private FormulaSheetService service;
    @Autowired private NamedParameterJdbcTemplate jdbc;

    private User ana;
    private Long chapterId;

    private static final String LESSON = """
            :::formula id=aria-trapez name="Aria trapezului"
            $A = \\frac{(B+b)h}{2}$
            :::
            :::formula id=pitagora name="Teorema lui Pitagora"
            $a^2+b^2=c^2$
            :::
            """;

    @BeforeEach
    void setUp() {
        ana = userRepository.save(new User("ana." + System.nanoTime() + "@scoala.ro", "Ana Pop", Role.STUDENT));
        chapterId = jdbc.queryForObject("SELECT id FROM en_chapters ORDER BY id LIMIT 1", Map.of(), Long.class);
        service.syncLesson(chapterId, LESSON);
    }

    private Long formula(String slug) {
        return jdbc.queryForObject("SELECT id FROM en_formulas WHERE chapter_id = :c AND slug = :s",
                Map.of("c", chapterId, "s", slug), Long.class);
    }

    private FormulaSheetService on(LocalDate day) {
        return service.withClock(Clock.fixed(day.atTime(10, 0).atZone(FormulaSheetService.ZONE).toInstant(),
                FormulaSheetService.ZONE));
    }

    @Test
    void theLessonSyncAddsNewBlocksUpdatesByIdAndRetiresTheRemovedOnes() {
        service.syncLesson(chapterId, """
                :::formula id=aria-trapez name="Aria trapezului (corectată)"
                $A = \\frac{(B+b)\\cdot h}{2}$
                :::
                """);
        var rows = jdbc.queryForList(
                "SELECT slug, name, retired FROM en_formulas WHERE chapter_id = :c ORDER BY slug", Map.of("c", chapterId));
        assertThat(rows).hasSize(2);
        assertThat(rows.get(0)).containsEntry("slug", "aria-trapez").containsEntry("name", "Aria trapezului (corectată)")
                .containsEntry("retired", false);
        assertThat(rows.get(1)).containsEntry("slug", "pitagora").containsEntry("retired", true);
        service.syncLesson(chapterId, LESSON); // back in the lesson: offered again
        assertThat(jdbc.queryForObject("SELECT retired FROM en_formulas WHERE id = :id",
                Map.of("id", formula("pitagora")), Boolean.class)).isFalse();
    }

    @Test
    void savingTheSameFormulaTwiceKeepsOneRow() throws Exception {
        String body = "{\"chapterId\":" + chapterId + ",\"slug\":\"pitagora\"}";
        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/student/formula-sheet").contentType(MediaType.APPLICATION_JSON).content(body)
                            .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")).with(csrf()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.name").value("Teorema lui Pitagora"));
        }
        assertThat(service.sheet(ana.getEmail()).entries()).hasSize(1);
    }

    @Test
    void anOwnFormulaNeedsANameAndLatexOfAtMostAThousandCharacters() throws Exception {
        mockMvc.perform(post("/api/student/formula-sheet").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Aria cercului\"}")
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")).with(csrf()))
                .andExpect(status().isBadRequest());
        assertThatThrownBy(() -> service.add(ana.getEmail(),
                new AddRequest(null, chapterId, null, "Lungă", "x".repeat(1001), null)))
                .isInstanceOf(FormulaSheetException.class);
        EntryDto own = service.add(ana.getEmail(), new AddRequest(null, chapterId, null, "Aria cercului", "$\\pi r^2$", "la cerc"));
        assertThat(own.own()).isTrue();
        assertThat(own.note()).isEqualTo("la cerc");
    }

    @Test
    void notKnownGoesToBoxOneForTomorrowAndKnownFromBoxTwoGoesToThreeInSevenDays() {
        LocalDate day = LocalDate.of(2026, 12, 7);
        EntryDto entry = service.add(ana.getEmail(), new AddRequest(formula("pitagora"), null, null, null, null, null));
        assertThat(on(day).drill(ana.getEmail())).extracting(EntryDto::id).contains(entry.id()); // new: due now

        EntryDto forgotten = on(day).answer(ana.getEmail(), entry.id(), false);
        assertThat(forgotten.box()).isEqualTo(1);
        assertThat(forgotten.dueOn()).isEqualTo(day.plusDays(1));
        assertThat(on(day).drill(ana.getEmail())).isEmpty();

        jdbc.update("UPDATE student_formula_sheet SET box = 2, due_on = :d WHERE id = :id",
                Map.of("d", day, "id", entry.id()));
        EntryDto known = on(day).answer(ana.getEmail(), entry.id(), true);
        assertThat(known.box()).isEqualTo(3);
        assertThat(known.dueOn()).isEqualTo(day.plusDays(7));
    }

    @Test
    void reorderNoteAndRemove() throws Exception {
        EntryDto a = service.add(ana.getEmail(), new AddRequest(formula("pitagora"), null, null, null, null, null));
        EntryDto b = service.add(ana.getEmail(), new AddRequest(formula("aria-trapez"), null, null, null, null, null));
        mockMvc.perform(put("/api/student/formula-sheet/order").contentType(MediaType.APPLICATION_JSON)
                        .content("[" + b.id() + "," + a.id() + "]")
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(service.sheet(ana.getEmail()).entries()).extracting(EntryDto::id).containsExactly(b.id(), a.id());
        service.updateNote(ana.getEmail(), a.id(), "folosesc la arii");
        assertThat(service.sheet(ana.getEmail()).entries().get(1).note()).isEqualTo("folosesc la arii");
        mockMvc.perform(delete("/api/student/formula-sheet/" + a.id())
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(service.sheet(ana.getEmail()).entries()).extracting(EntryDto::id).containsExactly(b.id());
    }

    @Test
    void anotherStudentsEntryIsNotFound() throws Exception {
        EntryDto mine = service.add(ana.getEmail(), new AddRequest(formula("pitagora"), null, null, null, null, null));
        User bogdan = userRepository.save(new User("bogdan." + System.nanoTime() + "@scoala.ro", "Bogdan", Role.STUDENT));
        mockMvc.perform(post("/api/student/formula-sheet/drill/" + mine.id()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"known\":true}")
                        .with(user(bogdan.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")).with(csrf()))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/student/formula-sheet/" + mine.id())
                        .with(user(bogdan.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")).with(csrf()))
                .andExpect(status().isNotFound());
    }

    @Test
    void adminEnFormulasIsForbiddenForStudentAndAllowedForTeacher() throws Exception {
        User prof = userRepository.save(new User("prof-f-" + System.nanoTime() + "@scoala.ro", "Prof Formule", Role.TEACHER));

        mockMvc.perform(get("/api/admin/en-formulas")
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/admin/en-formulas")
                        .with(user(prof.getEmail()).authorities(() -> "ROLE_TEACHER", () -> "STATUS_ACTIVE")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray());
    }

    @Test
    void copyingTheClassSheetDoesNotDuplicateWhatIsAlreadySaved() throws Exception {
        SchoolClass schoolClass = classRepository.save(new SchoolClass("Clasa " + System.nanoTime(), null));
        enrollmentRepository.save(new Enrollment(ana, schoolClass));
        mockMvc.perform(put("/api/admin/classes/" + schoolClass.getId() + "/formula-sheet").contentType(MediaType.APPLICATION_JSON)
                        .content("[" + formula("aria-trapez") + "," + formula("pitagora") + "]")
                        .with(user("admin@x.ro").authorities(() -> "ROLE_ADMIN", () -> "STATUS_ACTIVE")).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
        service.add(ana.getEmail(), new AddRequest(formula("pitagora"), null, null, null, null, null));
        mockMvc.perform(post("/api/student/formula-sheet/copy-class")
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.added").value(1));
        assertThat(service.sheet(ana.getEmail()).entries()).hasSize(2);
        mockMvc.perform(get("/api/student/formula-sheet")
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.classSheet").value(2));
    }

    @Test
    void theStartSyncGivesTheLessonsApprovedBeforeTheirFormulasAndLeavesTheDraftsAlone() {
        String stamp = String.valueOf(System.nanoTime());
        Long approved = lesson("F" + stamp.substring(stamp.length() - 7) + "A", "approved");
        Long draft = lesson("F" + stamp.substring(stamp.length() - 7) + "D", "draft");
        try {
            service.syncApprovedLessons();
            service.syncApprovedLessons(); // twice: the same rows
            assertThat(jdbc.queryForList("SELECT slug FROM en_formulas WHERE chapter_id = :c AND NOT retired ORDER BY position",
                    Map.of("c", approved), String.class)).containsExactly("teorema-bisectoarei", "formula-2");
            assertThat(jdbc.queryForObject("SELECT count(*) FROM en_formulas WHERE chapter_id = :c", Map.of("c", draft),
                    Integer.class)).isZero();
        } finally {
            jdbc.update("DELETE FROM en_chapters WHERE id IN (:ids)", Map.of("ids", List.of(approved, draft)));
        }
    }

    private Long lesson(String code, String status) {
        Long id = jdbc.queryForObject("INSERT INTO en_chapters (code, title, area, position) VALUES (:code, 'Lecție', "
                + "'ALGEBRA', 999) RETURNING id", Map.of("code", code), Long.class);
        jdbc.update("INSERT INTO en_chapter_lessons (chapter_id, markdown, claims_json, sources_json, status) "
                        + "VALUES (:c, :m, '[]', '[]', :s)",
                Map.of("c", id, "s", status, "m", String.join("\n",
                        "## Formule și proprietăți",
                        "- **Teorema bisectoarei:** $\\frac{AB}{AC} = \\frac{BD}{DC}$",
                        "- $a^2 + b^2 = c^2$")));
        return id;
    }
}
