package ro.mathlms.folders;

import org.junit.jupiter.api.AfterEach;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.folders.QuizFolders.FolderDto;
import ro.mathlms.folders.QuizFolders.FolderRequest;
import ro.mathlms.folders.QuizFolders.PlaceRequest;
import ro.mathlms.folders.QuizFolders.PlacedTestDto;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.List;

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

/** The teacher's folders of tests on real Postgres: folders in folders, each teacher their own, nothing lost by deleting one. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class QuizFoldersIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private QuizFolders folders;
    @Autowired private UserRepository users;
    @Autowired private QuizRepository quizzes;
    @Autowired private JdbcTemplate jdbc;

    private User teacher;
    private User colleague;
    private Quiz mine;
    private Quiz mineToo;
    private Quiz theirs;

    @BeforeEach
    void setUp() {
        long stamp = System.nanoTime();
        teacher = users.save(teacher("foldere" + stamp + "@scoala.ro"));
        colleague = users.save(teacher("colegul" + stamp + "@scoala.ro"));
        mine = quizzes.save(test("Testul 1", teacher));
        mineToo = quizzes.save(test("Testul 2", teacher));
        theirs = quizzes.save(test("Testul colegului", colleague));
    }

    @AfterEach
    void tearDown() {
        quizzes.deleteAll(List.of(mine, mineToo, theirs));
        users.deleteAll(List.of(teacher, colleague)); // the folders go with their owner
        assertThat(jdbc.queryForObject("SELECT count(*) FROM quiz_folders WHERE owner_id IN (?, ?)", Long.class,
                teacher.getId(), colleague.getId())).isZero();
    }

    private static User teacher(String email) {
        return new User(email, "Prof Ana", Role.TEACHER);
    }

    private static Quiz test(String title, User author) {
        Quiz quiz = new Quiz(title, null);
        quiz.ownedBy(author.getId());
        return quiz;
    }

    private FolderDto folder(String name, FolderDto in) {
        return folders.add(teacher.getId(), new FolderRequest(name, in == null ? null : in.id()));
    }

    private void place(FolderDto in, Quiz... tests) {
        folders.place(teacher.getId(), new PlaceRequest(List.of(tests).stream().map(Quiz::getId).toList(), in == null ? null : in.id()));
    }

    private int answer(MockHttpServletRequestBuilder request, User who, String body) throws Exception {
        return mockMvc.perform(request.with(user(who.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_TEACHER"),
                        new SimpleGrantedAuthority("STATUS_ACTIVE"))).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse().getStatus();
    }

    @Test
    void foldersLieInFoldersAndATestInOneOfThem() {
        FolderDto publisher = folder("  Editura   Art ", null);
        FolderDto year = folder("2026", publisher);
        place(publisher, mine, mineToo);
        place(year, mine); // moved, not copied

        assertThat(publisher.name()).isEqualTo("Editura Art");
        assertThat(folders.of(teacher.getId()).folders()).containsExactly(publisher, year);
        assertThat(folders.of(teacher.getId()).tests()).containsExactlyInAnyOrder(
                new PlacedTestDto(mine.getId(), year.id()), new PlacedTestDto(mineToo.getId(), publisher.id()));

        place(null, mine);
        assertThat(folders.of(teacher.getId()).tests()).containsExactly(new PlacedTestDto(mineToo.getId(), publisher.id()));
        assertThat(folders.of(colleague.getId()).folders()).isEmpty();
    }

    @Test
    void deletingAFolderLeavesWhatItHeldWhereItWas() {
        FolderDto publisher = folder("Art", null);
        FolderDto book = folder("Culegere", publisher);
        FolderDto year = folder("2026", book);
        place(book, mine);

        folders.remove(teacher.getId(), book.id());
        assertThat(folders.of(teacher.getId()).folders()).containsExactly(publisher, new FolderDto(year.id(), "2026", publisher.id()));
        assertThat(folders.of(teacher.getId()).tests()).containsExactly(new PlacedTestDto(mine.getId(), publisher.id()));

        folders.remove(teacher.getId(), publisher.id());
        assertThat(folders.of(teacher.getId()).folders()).containsExactly(new FolderDto(year.id(), "2026", null));
        assertThat(folders.of(teacher.getId()).tests()).isEmpty();
        assertThat(quizzes.existsById(mine.getId())).isTrue();
    }

    @Test
    void aFolderIsMovedButNeverIntoItself() {
        FolderDto art = folder("Art", null);
        FolderDto year = folder("2026", art);
        FolderDto deep = folder("Teste", year);

        assertThatThrownBy(() -> folders.change(teacher.getId(), art.id(), new FolderRequest("Art", deep.id())))
                .isInstanceOf(FolderException.class).hasMessage("Un folder nu poate sta în el însuși.");
        assertThatThrownBy(() -> folders.change(teacher.getId(), art.id(), new FolderRequest("Art", art.id())))
                .isInstanceOf(FolderException.class);
        folders.change(teacher.getId(), deep.id(), new FolderRequest("Teste EN", null));
        assertThat(folders.of(teacher.getId()).folders()).contains(new FolderDto(deep.id(), "Teste EN", null));
    }

    @Test
    void aNameIsTakenOnlyInTheSamePlace() {
        FolderDto art = folder("Art", null);
        folder("2026", art);
        assertThatThrownBy(() -> folder("ART", null)).hasMessage("Ai deja aici un folder „ART”.");
        FolderDto other = folder("2026", null); // in another place
        folders.change(teacher.getId(), art.id(), new FolderRequest("art", null)); // its own name
        assertThatThrownBy(() -> folders.change(teacher.getId(), other.id(), new FolderRequest("2026", art.id())))
                .isInstanceOf(FolderException.class);
    }

    @Test
    void aTeacherReachesOnlyTheirOwnFoldersAndTests() throws Exception {
        FolderDto art = folder("Art", null);
        String address = "/api/admin/quiz-folders/" + art.id();

        assertThat(answer(put(address), colleague, "{\"name\":\"X\"}")).isEqualTo(404);
        assertThat(answer(delete(address), colleague, "")).isEqualTo(404);
        assertThat(answer(post("/api/admin/quiz-folders"), colleague, "{\"name\":\"X\",\"parentId\":" + art.id() + "}")).isEqualTo(404);
        String into = "{\"quizIds\":[%d],\"folderId\":%d}";
        assertThat(answer(put("/api/admin/quiz-folders/tests"), colleague, into.formatted(theirs.getId(), art.id()))).isEqualTo(404);
        assertThat(answer(put("/api/admin/quiz-folders/tests"), teacher, into.formatted(theirs.getId(), art.id()))).isEqualTo(404);
        assertThat(answer(put("/api/admin/quiz-folders/tests"), teacher, into.formatted(999_999_999L, art.id()))).isEqualTo(404);
        assertThat(folders.of(teacher.getId()).tests()).isEmpty();

        assertThat(answer(put("/api/admin/quiz-folders/tests"), teacher, into.formatted(mine.getId(), art.id()))).isEqualTo(204);
        assertThat(answer(post("/api/admin/quiz-folders"), teacher, "{\"name\":\"  \"}")).isEqualTo(400);
        mockMvc.perform(get("/api/admin/quiz-folders").with(user(teacher.getEmail()).authorities(
                        new SimpleGrantedAuthority("ROLE_TEACHER"), new SimpleGrantedAuthority("STATUS_ACTIVE"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.folders[0].name").value("Art"))
                .andExpect(jsonPath("$.tests[0].quizId").value(mine.getId()));
    }

    @Test
    void aDeletedTestLeavesItsFolder() {
        FolderDto art = folder("Art", null);
        Quiz gone = quizzes.save(test("De șters", teacher));
        place(art, gone);
        quizzes.delete(gone);
        assertThat(folders.of(teacher.getId()).tests()).isEmpty();
    }
}
