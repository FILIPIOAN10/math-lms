package ro.mathlms.push;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {
        "app.push.enabled=true",
        "app.push.public-key=test-public-key",
        "app.push.private-key=test-private-key",
        "app.push.subject=mailto:test@mathlms.ro"
})
@AutoConfigureMockMvc
class PushControllerIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @MockitoBean private PushSender webPushSender;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;

    private String stamp;
    private User ana;
    private User other;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        ana = userRepository.save(new User("push-ana-" + stamp + "@scoala.ro", "Ana Push", Role.STUDENT));
        other = userRepository.save(new User("push-alt-" + stamp + "@scoala.ro", "Alt Push", Role.STUDENT));
    }

    private RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(() -> "ROLE_" + u.getRole().name(), () -> "STATUS_ACTIVE");
    }

    @Test
    void subscribingAddsDeviceOnlyToMyListAndOtherAccountCannotDeleteIt() throws Exception {
        String payload = """
                {
                  "endpoint": "https://fcm.googleapis.com/fcm/send/dev-%s",
                  "keys": {
                    "p256dh": "BOr7testKeyP256dhValue1234567890",
                    "auth": "authSecret123456"
                  }
                }
                """.formatted(stamp);

        mockMvc.perform(post("/api/push/subscriptions").with(as(ana)).with(csrf())
                        .header("User-Agent", "Mozilla/5.0 TestBrowser")
                        .contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isNoContent());

        JsonNode myDevices = objectMapper.readTree(mockMvc.perform(get("/api/push/subscriptions").with(as(ana)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(myDevices).hasSize(1);
        assertThat(myDevices.get(0).get("userAgent").asString()).isEqualTo("Mozilla/5.0 TestBrowser");
        long deviceId = myDevices.get(0).get("id").asLong();

        JsonNode otherDevices = objectMapper.readTree(mockMvc.perform(get("/api/push/subscriptions").with(as(other)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(otherDevices).isEmpty();

        mockMvc.perform(delete("/api/push/subscriptions/{id}", deviceId).with(as(other)).with(csrf()))
                .andExpect(status().isNotFound());

        JsonNode stillThere = objectMapper.readTree(mockMvc.perform(get("/api/push/subscriptions").with(as(ana)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(stillThere).hasSize(1);
    }

    private String device(String name) {
        return """
                {"endpoint": "https://fcm.googleapis.com/fcm/send/%s-%s",
                 "keys": {"p256dh": "BOr7testKeyP256dhValue1234567890", "auth": "authSecret123456"}}
                """.formatted(name, stamp);
    }

    private JsonNode devices(User who) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get("/api/push/subscriptions").with(as(who)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    @Test
    void thePublicKeyIsServedWhenPushIsOn() throws Exception {
        mockMvc.perform(get("/api/push/public-key").with(as(ana)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.publicKey").value("test-public-key"));
    }

    @Test
    void aDeviceIsRemovedByIdOnceAndTheCurrentOneByItsEndpoint() throws Exception {
        for (String name : new String[] {"laptop", "telefon"}) {
            mockMvc.perform(post("/api/push/subscriptions").with(as(ana)).with(csrf())
                            .contentType(MediaType.APPLICATION_JSON).content(device(name)))
                    .andExpect(status().isNoContent());
        }
        assertThat(devices(ana)).hasSize(2);

        String phone = "https://fcm.googleapis.com/fcm/send/telefon-" + stamp;
        mockMvc.perform(delete("/api/push/subscriptions/current").param("endpoint", phone).with(as(other)).with(csrf()))
                .andExpect(status().isNoContent()); // someone else's endpoint: nothing happens
        assertThat(devices(ana)).hasSize(2);
        mockMvc.perform(delete("/api/push/subscriptions/current").param("endpoint", phone).with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/push/subscriptions/current").param("endpoint", phone).with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent()); // a second time does nothing more
        assertThat(devices(ana)).hasSize(1);

        long laptop = devices(ana).get(0).get("id").asLong();
        mockMvc.perform(delete("/api/push/subscriptions/{id}", laptop).with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/push/subscriptions/{id}", laptop).with(as(ana)).with(csrf()))
                .andExpect(status().isNotFound()); // already gone
        assertThat(devices(ana)).isEmpty();
    }

    @Test
    void preferencesWithoutQuietHoursAreA400() throws Exception {
        mockMvc.perform(put("/api/me/notification-push").with(as(ana)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"types\": {\"ANNOUNCEMENT\": true}}"))
                .andExpect(status().isBadRequest());
    }

    private org.springframework.test.web.servlet.ResultActions saveReminder(User who, String time) throws Exception {
        return mockMvc.perform(put("/api/me/notification-push").with(as(who)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("""
                        {"types": {}, "quietFrom": "22:00", "quietTo": "07:00", "studyReminderAt": %s}""".formatted(time)));
    }

    @Test
    void aStudentChoosesTheHourOfTheDailyReminderAndNobodyElseHasOne() throws Exception {
        saveReminder(ana, "\"18:33\"").andExpect(status().isOk())
                .andExpect(jsonPath("$.studyReminderAt").value("18:30")); // in steps of five minutes, as the job runs
        mockMvc.perform(get("/api/me/notification-push").with(as(ana)))
                .andExpect(jsonPath("$.studyReminderAt").value("18:30"))
                .andExpect(jsonPath("$.types.STUDY_REMINDER").value(true));
        saveReminder(ana, "\"seara\"").andExpect(status().isBadRequest());
        saveReminder(ana, "null").andExpect(status().isOk());
        assertThat(userRepository.findById(ana.getId()).orElseThrow().getStudyReminderAt()).isNull();

        User parent = userRepository.save(new User("push-parinte-" + stamp + "@scoala.ro", "Un Părinte", Role.PARENT));
        saveReminder(parent, "\"18:30\"").andExpect(status().isBadRequest());
        saveReminder(parent, "null").andExpect(status().isOk());
    }

    @Test
    void unauthenticatedRequestsAre401() throws Exception {
        mockMvc.perform(get("/api/push/subscriptions"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/push/subscriptions").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/me/notification-push"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void savedPreferencesAreReadBack() throws Exception {
        String body = """
                {
                  "types": {
                    "ANNOUNCEMENT": false,
                    "RESULT_READY": true
                  },
                  "quietFrom": "21:30",
                  "quietTo": "07:15"
                }
                """;

        mockMvc.perform(put("/api/me/notification-push").with(as(ana)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.types.ANNOUNCEMENT").value(false))
                .andExpect(jsonPath("$.types.RESULT_READY").value(true))
                .andExpect(jsonPath("$.quietFrom").value("21:30"))
                .andExpect(jsonPath("$.quietTo").value("07:15"));

        mockMvc.perform(get("/api/me/notification-push").with(as(ana)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.types.ANNOUNCEMENT").value(false))
                .andExpect(jsonPath("$.types.RESULT_READY").value(true))
                .andExpect(jsonPath("$.quietFrom").value("21:30"))
                .andExpect(jsonPath("$.quietTo").value("07:15"));
    }
}
