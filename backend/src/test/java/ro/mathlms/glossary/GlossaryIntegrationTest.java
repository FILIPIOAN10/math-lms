package ro.mathlms.glossary;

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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.enchapter.EnArea;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.glossary.Glossary.TermDto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The dictionary on real Postgres: written by the admin, one entry per term, read by every active account. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class GlossaryIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private Glossary glossary;
    @Autowired private EnChapterRepository chapters;
    @Autowired private JdbcTemplate jdbc;

    private EnChapter chapter;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        chapter = chapters.save(new EnChapter("G" + stamp.substring(stamp.length() - 6), "Cercul", EnArea.GEOMETRY, 971, null));
    }

    @AfterEach
    void tearDown() {
        jdbc.update("DELETE FROM glossary_terms");
    }

    private static RequestPostProcessor as(String role) {
        return user(role.toLowerCase() + "@scoala.ro").authorities(new SimpleGrantedAuthority("ROLE_" + role),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private ResultActions send(MockHttpServletRequestBuilder request, String role, String term, String definition, Long chapterId)
            throws Exception {
        return mockMvc.perform(request.with(as(role)).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"term\":\"" + term + "\",\"definition\":\"" + definition + "\",\"chapterId\":" + chapterId + "}"));
    }

    @Test
    void aTermIsAddedChangedAndRemoved() throws Exception {
        send(post("/api/admin/glossary"), "ADMIN", " Raza   cercului ", "Distanța de la centru.", chapter.getId())
                .andExpect(status().isNoContent());
        TermDto saved = glossary.all().getFirst();
        assertThat(saved).isEqualTo(new TermDto(saved.id(), "Raza cercului", "Distanța de la centru.", chapter.getId(), chapter.getCode()));

        send(put("/api/admin/glossary/" + saved.id()), "ADMIN", "Raza cercului", "Jumătate din diametru.", null)
                .andExpect(status().isNoContent());
        assertThat(glossary.all()).containsExactly(new TermDto(saved.id(), "Raza cercului", "Jumătate din diametru.", null, null));

        mockMvc.perform(delete("/api/admin/glossary/" + saved.id()).with(as("ADMIN")).with(csrf())).andExpect(status().isNoContent());
        assertThat(glossary.all()).isEmpty();
        mockMvc.perform(delete("/api/admin/glossary/" + saved.id()).with(as("ADMIN")).with(csrf())).andExpect(status().isNotFound());
    }

    @Test
    void aTermIsInItOnceWhateverItsCapitals() throws Exception {
        send(post("/api/admin/glossary"), "ADMIN", "Diametru", "Coarda prin centru.", null).andExpect(status().isNoContent());
        send(post("/api/admin/glossary"), "ADMIN", "diametru", "Altceva.", null).andExpect(status().isConflict());
        send(post("/api/admin/glossary"), "ADMIN", "Coardă", "Segment.", null).andExpect(status().isNoContent());
        Long chord = glossary.all().stream().filter(t -> t.term().equals("Coardă")).findFirst().orElseThrow().id();
        send(put("/api/admin/glossary/" + chord), "ADMIN", "DIAMETRU", "Segment.", null).andExpect(status().isConflict());
        assertThat(glossary.all()).extracting(TermDto::term).containsExactly("Coardă", "Diametru");
    }

    @Test
    void theTermOutlivesItsChapterAndAMissingChapterIsRefused() throws Exception {
        send(post("/api/admin/glossary"), "ADMIN", "Arc", "Parte din cerc.", 999_999_999L).andExpect(status().isNotFound());
        send(post("/api/admin/glossary"), "ADMIN", "Arc", "Parte din cerc.", chapter.getId()).andExpect(status().isNoContent());
        chapters.deleteById(chapter.getId());
        assertThat(glossary.all()).singleElement().extracting(TermDto::chapterId).isNull();
    }

    @Test
    void everyActiveAccountReadsAndOnlyTheAdminWrites() throws Exception {
        mockMvc.perform(get("/api/glossary").with(as("PARENT"))).andExpect(status().isOk());
        mockMvc.perform(get("/api/glossary").with(user("nou@scoala.ro").roles("STUDENT"))).andExpect(status().isForbidden());
        send(post("/api/admin/glossary"), "TEACHER", "Arc", "Parte din cerc.", null).andExpect(status().isForbidden());
        send(post("/api/admin/glossary"), "STUDENT", "Arc", "Parte din cerc.", null).andExpect(status().isForbidden());
        send(post("/api/admin/glossary"), "ADMIN", "Arc", " ", null).andExpect(status().isBadRequest());
    }
}
