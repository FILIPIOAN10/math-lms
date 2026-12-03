package ro.mathlms.auth;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The first-run state kept on the server (V88): a new account has neither seen the tour nor hidden "Primii pași";
 * "complete" / "reset" / "hide" change only the caller's own account and show up in /api/auth/me and /api/me/account.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class OnboardingControllerTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;

    private User ana;
    private User bogdan;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        ana = userRepository.save(new User("ana-" + stamp + "@scoala.ro", "Ana Pop", Role.STUDENT));
        bogdan = userRepository.save(new User("bogdan-" + stamp + "@scoala.ro", "Bogdan Ene", Role.PARENT));
    }

    private RequestPostProcessor as(User user) {
        return user(user.getEmail()).authorities(() -> "ROLE_" + user.getRole().name(), () -> "STATUS_ACTIVE");
    }

    private JsonNode account(User user) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get("/api/me/account").with(as(user)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    private JsonNode me(User user) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get("/api/auth/me").with(as(user)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    @Test
    void aNewAccountHasNotSeenTheTourNorHiddenTheChecklist() throws Exception {
        assertThat(account(ana).get("tourCompleted").asBoolean()).isFalse();
        assertThat(account(ana).get("checklistHidden").asBoolean()).isFalse();
        assertThat(me(ana).get("tourCompleted").asBoolean()).isFalse();
        assertThat(me(ana).get("checklistHidden").asBoolean()).isFalse();
    }

    @Test
    void completingAndResettingTheTourChangesOnlyTheCallersAccount() throws Exception {
        mockMvc.perform(post("/api/me/tour/complete").with(as(ana)).with(csrf())).andExpect(status().isNoContent());
        assertThat(me(ana).get("tourCompleted").asBoolean()).isTrue();
        assertThat(me(bogdan).get("tourCompleted").asBoolean()).isFalse();

        // Twice is fine: the first moment stays.
        mockMvc.perform(post("/api/me/tour/complete").with(as(ana)).with(csrf())).andExpect(status().isNoContent());
        assertThat(userRepository.findById(ana.getId()).orElseThrow().getTourCompletedAt()).isNotNull();

        mockMvc.perform(post("/api/me/tour/reset").with(as(ana)).with(csrf())).andExpect(status().isNoContent());
        assertThat(account(ana).get("tourCompleted").asBoolean()).isFalse();
    }

    @Test
    void hidingTheChecklistIsRemembered() throws Exception {
        mockMvc.perform(post("/api/me/checklist/hide").with(as(bogdan)).with(csrf())).andExpect(status().isNoContent());
        assertThat(account(bogdan).get("checklistHidden").asBoolean()).isTrue();
        assertThat(account(ana).get("checklistHidden").asBoolean()).isFalse();
    }

    @Test
    void theWeeklyDigestPreferenceIsOnByDefaultAndCanBeTurnedOff() throws Exception {
        assertThat(account(bogdan).get("weeklyDigestEnabled").asBoolean()).isTrue();
        mockMvc.perform(put("/api/me/preferences").with(as(bogdan)).with(csrf())
                        .contentType("application/json").content("{\"weeklyDigestEnabled\":false}"))
                .andExpect(status().isNoContent());
        assertThat(account(bogdan).get("weeklyDigestEnabled").asBoolean()).isFalse();
        mockMvc.perform(put("/api/me/preferences").with(as(bogdan)).with(csrf())
                        .contentType("application/json").content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void withoutCsrfTheChangeIsRefused() throws Exception {
        mockMvc.perform(post("/api/me/tour/complete").with(as(ana))).andExpect(status().isForbidden());
    }
}
