package ro.mathlms.monitoring;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;

import java.util.Collections;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class UsageControllerTest {

    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;

    @BeforeEach
    void nothingCountedYet() {
        jdbc.update("delete from usage_daily");
    }

    private static RequestPostProcessor as(String role) {
        return user("ana@scoala.ro").authorities(() -> "STATUS_ACTIVE", () -> "ROLE_" + role);
    }

    private ResultActions send(String role, String... events) throws Exception {
        return mvc.perform(post("/api/usage").with(as(role)).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"events\": [" + String.join(",", events) + "]}"));
    }

    private static String event(String name, String page) {
        return "{\"name\": \"" + name + "\", \"page\": \"" + page + "\"}";
    }

    @Test
    void theSameEventTwiceIsOneRowThatCountsTwo() throws Exception {
        send("STUDENT", event("PAGE_VIEW", "/capitole/7"), event("PAGE_VIEW", "/capitole/12?x=1"))
                .andExpect(status().isNoContent());
        assertThat(jdbc.queryForMap("select role, name, page, count from usage_daily"))
                .containsEntry("role", "STUDENT").containsEntry("name", "PAGE_VIEW")
                .containsEntry("page", "/capitole/:id").containsEntry("count", 2);

        send("STUDENT", event("PAGE_VIEW", "/capitole/7")).andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("select count from usage_daily", Integer.class)).isEqualTo(3);
    }

    @Test
    void whatIsNotAnEventIsRefusedAndNothingOfTheRequestIsCounted() throws Exception {
        String good = event("PAGE_VIEW", "/");
        send("STUDENT", good, event("STUDENT_NAME", "/")).andExpect(status().isBadRequest());
        send("STUDENT", good, "{\"page\": \"/\"}").andExpect(status().isBadRequest());
        send("STUDENT", good, "null").andExpect(status().isBadRequest());
        send("STUDENT").andExpect(status().isBadRequest());
        send("STUDENT", Collections.nCopies(21, good).toArray(String[]::new)).andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("select count(*) from usage_daily", Integer.class)).isZero();

        mvc.perform(post("/api/usage").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"events\": [" + good + "]}")).andExpect(status().isUnauthorized());
    }

    @Test
    void theAdminReadsThePagesByRoleAndHowManyTestsWereHandedIn() throws Exception {
        send("STUDENT", event("PAGE_VIEW", "/quizzes"), event("PAGE_VIEW", "/quizzes"),
                "{\"name\": \"TEST_STARTED\"}", "{\"name\": \"TEST_STARTED\"}", "{\"name\": \"TEST_SUBMITTED\"}");
        send("PARENT", event("PAGE_VIEW", "/"));
        jdbc.update("insert into usage_daily values (current_date - 60, 'STUDENT', 'PAGE_VIEW', '/old', 9)");

        mvc.perform(get("/api/admin/usage").with(as("ADMIN"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.days").value(30))
                .andExpect(jsonPath("$.pages", hasSize(2)))
                .andExpect(jsonPath("$.pages[0].page").value("/quizzes"))
                .andExpect(jsonPath("$.pages[0].role").value("STUDENT"))
                .andExpect(jsonPath("$.pages[0].count").value(2))
                .andExpect(jsonPath("$.testsStarted").value(2))
                .andExpect(jsonPath("$.testsSubmitted").value(1))
                .andExpect(jsonPath("$.testsLeft").value(0));
        mvc.perform(get("/api/admin/usage?days=90").with(as("ADMIN")))
                .andExpect(jsonPath("$.pages[0].page").value("/old"));
        mvc.perform(get("/api/admin/usage").with(as("TEACHER"))).andExpect(status().isForbidden());
    }

    @Test
    void anAddressKeepsNoIdNoQueryAndNoCodeOfAPrintedSheet() {
        assertThat(UsageCounts.page("/admin/classes/14/mastery")).isEqualTo("/admin/classes/:id/mastery");
        assertThat(UsageCounts.page("/admin/en-chapters/3#lectie")).isEqualTo("/admin/en-chapters/:id");
        assertThat(UsageCounts.page("/p/Xy_9-kQ/B")).isEqualTo("/p/:id");
        assertThat(UsageCounts.page("/p/looks-like-a-word/a")).isEqualTo("/p/:id");
        assertThat(UsageCounts.page("/quizzes/ana@scoala.ro")).isEqualTo("/quizzes/:id");
        assertThat(UsageCounts.page("/")).isEqualTo("/");
        assertThat(UsageCounts.page(null)).isEmpty();
    }
}
