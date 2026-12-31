package ro.mathlms.enchapter;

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

import java.util.Collections;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** „Ai înțeles?" on real Postgres: the teacher saves the whole list, everyone reads it in order. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class LessonChecksIntegrationTest {

    private static final String CHECK = "{\"question\":\"Cât face $2+2$?\",\"options\":[\"3\",\"4\"],\"correctIndex\":1,"
            + "\"explanation\":\"Doi și cu doi fac patru.\"}";
    private static final String BARE = "{\"question\":\"E 9 număr prim?\",\"options\":[\"da\",\"nu\",\"depinde\"],\"correctIndex\":1}";

    @Autowired private MockMvc mockMvc;
    @Autowired private EnChapterRepository chapters;
    @Autowired private JdbcTemplate jdbc;

    private Long chapter;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        chapter = chapters.save(new EnChapter("C" + stamp.substring(stamp.length() - 6), "Fracții", EnArea.ALGEBRA, 970, null)).getId();
    }

    private static RequestPostProcessor as(String role) {
        return user(role.toLowerCase() + "@scoala.ro").authorities(new SimpleGrantedAuthority("ROLE_" + role),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private ResultActions save(Long id, String role, String... checks) throws Exception {
        return mockMvc.perform(put("/api/admin/en-chapters/" + id + "/checks").with(as(role)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"checks\":[" + String.join(",", checks) + "]}"));
    }

    private ResultActions read(String role) throws Exception {
        return mockMvc.perform(get("/api/en-chapters/" + chapter + "/checks").with(as(role))).andExpect(status().isOk());
    }

    @Test
    void whatTheTeacherSavesIsReadInOrderAndASecondSaveReplacesIt() throws Exception {
        read("STUDENT").andExpect(jsonPath("$.length()").value(0));

        save(chapter, "ADMIN", CHECK, BARE).andExpect(status().isOk());
        read("STUDENT").andExpect(jsonPath("$[0].question").value("Cât face $2+2$?"))
                .andExpect(jsonPath("$[0].options[1]").value("4"))
                .andExpect(jsonPath("$[0].correctIndex").value(1))
                .andExpect(jsonPath("$[0].explanation").value("Doi și cu doi fac patru."))
                .andExpect(jsonPath("$[1].explanation").doesNotExist());

        save(chapter, "ADMIN", BARE).andExpect(status().isOk());
        read("PARENT").andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].options.length()").value(3));
    }

    @Test
    void atMostTenWithTwoToFourOptionsAndTheRightOneAmongThem() throws Exception {
        save(chapter, "ADMIN", Collections.nCopies(11, CHECK).toArray(String[]::new)).andExpect(status().isBadRequest());
        save(chapter, "ADMIN", CHECK.replace("[\"3\",\"4\"]", "[\"4\"]")).andExpect(status().isBadRequest());
        save(chapter, "ADMIN", CHECK.replace("[\"3\",\"4\"]", "[\"1\",\"2\",\"3\",\"4\",\"5\"]")).andExpect(status().isBadRequest());
        save(chapter, "ADMIN", CHECK.replace("\"correctIndex\":1", "\"correctIndex\":2")).andExpect(status().isBadRequest());
        save(chapter, "ADMIN", CHECK.replace("\"3\"", "\" \"")).andExpect(status().isBadRequest());
        read("STUDENT").andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void onlyTheAdminWritesAndTheyGoWithTheChapter() throws Exception {
        save(chapter, "TEACHER", CHECK).andExpect(status().isForbidden());
        save(chapter, "STUDENT", CHECK).andExpect(status().isForbidden());
        save(999_999_999L, "ADMIN", CHECK).andExpect(status().isNotFound());

        save(chapter, "ADMIN", CHECK).andExpect(status().isOk());
        chapters.deleteById(chapter);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM lesson_checks WHERE en_chapter_id = ?", Integer.class, chapter)).isZero();
    }
}
