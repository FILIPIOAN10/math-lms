package ro.mathlms.notification;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.Instant;
import java.sql.Timestamp;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.anonymous;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The bell's API on real Postgres: everyone sees only their own notifications, newest first; reading someone else's is
 * the same 404 as one that does not exist; the unread count follows "read" and "read all"; anonymous gets 401.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class NotificationControllerTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private NotificationService service;
    @Autowired private NotificationRepository repository;
    @Autowired private TransactionTemplate tx;
    @Autowired private JdbcTemplate jdbc;

    private User ana;
    private User bogdan;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        ana = userRepository.save(new User("ana-" + stamp + "@scoala.ro", "Ana Pop", Role.STUDENT));
        bogdan = userRepository.save(new User("bogdan-" + stamp + "@scoala.ro", "Bogdan Ene", Role.STUDENT));
    }

    private RequestPostProcessor as(User user) {
        return user(user.getEmail()).authorities(
                () -> "ROLE_" + user.getRole().name(), () -> "STATUS_ACTIVE");
    }

    private void notify(User user, String title) {
        tx.executeWithoutResult(s -> service.notify(user, NotificationType.ASSIGNMENT_NEW, title, "Termen: vineri",
                "/quizzes"));
    }

    private JsonNode list(User user) throws Exception {
        String body = mockMvc.perform(get("/api/notifications").with(as(user)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body);
    }

    private long unread(User user) throws Exception {
        String body = mockMvc.perform(get("/api/notifications/unread-count").with(as(user)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body).get("count").asLong();
    }

    @Test
    void everyoneSeesOnlyTheirOwnNewestFirst() throws Exception {
        notify(ana, "Temă nouă: Fracții");
        notify(ana, "Temă nouă: Ecuații");
        notify(bogdan, "Temă nouă: Geometrie");

        JsonNode mine = list(ana);
        assertThat(mine).hasSize(2);
        assertThat(mine.get(0).get("title").asString()).isEqualTo("Temă nouă: Ecuații");
        assertThat(mine.get(0).get("type").asString()).isEqualTo("ASSIGNMENT_NEW");
        assertThat(mine.get(0).get("link").asString()).isEqualTo("/quizzes");
        assertThat(mine.get(0).get("readAt").isNull()).isTrue();
        assertThat(mine.get(0).get("createdAt").asString()).isNotBlank();
    }

    @Test
    void readingSomeoneElsesNotificationIsA404AndChangesNothing() throws Exception {
        notify(bogdan, "Temă nouă: Geometrie");
        long theirs = list(bogdan).get(0).get("id").asLong();

        mockMvc.perform(post("/api/notifications/" + theirs + "/read").with(as(ana)).with(csrf()))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/notifications/999999999/read").with(as(ana)).with(csrf()))
                .andExpect(status().isNotFound());

        assertThat(unread(bogdan)).isEqualTo(1);
    }

    @Test
    void theUnreadCountDropsAfterReadAndReadAll() throws Exception {
        notify(ana, "Unu");
        notify(ana, "Doi");
        notify(ana, "Trei");
        notify(bogdan, "Al lui Bogdan");
        assertThat(unread(ana)).isEqualTo(3);

        long first = list(ana).get(0).get("id").asLong();
        mockMvc.perform(post("/api/notifications/" + first + "/read").with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent());
        // A second "read" of the same one is harmless.
        mockMvc.perform(post("/api/notifications/" + first + "/read").with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(unread(ana)).isEqualTo(2);
        assertThat(list(ana).get(0).get("readAt").isNull()).isFalse();

        mockMvc.perform(post("/api/notifications/read-all").with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(unread(ana)).isZero();
        assertThat(unread(bogdan)).isEqualTo(1);
    }

    @Test
    void theListHoldsTheLatestThirty() throws Exception {
        for (int i = 0; i < 32; i++) {
            notify(ana, "Nr. " + i);
        }
        JsonNode mine = list(ana);
        assertThat(mine).hasSize(30);
        assertThat(mine.get(0).get("title").asString()).isEqualTo("Nr. 31");
        assertThat(unread(ana)).isEqualTo(32);
    }

    @Test
    void anErasedOrMissingRecipientGetsNothing() throws Exception {
        tx.executeWithoutResult(s -> service.notifyMany(java.util.Arrays.asList(ana, null),
                NotificationType.RESULT_READY, "Nota e gata", null, "/progress"));
        assertThat(unread(ana)).isEqualTo(1);
    }

    @Test
    void outsideATransactionNothingCanBeNotified() {
        assertThatThrownBy(() -> service.notify(ana, NotificationType.ASSIGNMENT_NEW, "x", null, "/quizzes"))
                .isInstanceOf(IllegalTransactionStateException.class);
    }

    @Test
    void theCleanupDeletesReadNotificationsAfterSixtyDaysAndUnreadOnesAfterHalfAYear() throws Exception {
        notify(ana, "Veche citită");
        notify(ana, "Veche necitită");
        notify(ana, "Nouă citită");
        notify(ana, "Foarte veche necitită");
        List<Long> ids = repository.findAll().stream().filter(n -> n.getUserId().equals(ana.getId()))
                .map(Notification::getId).sorted().toList();
        Timestamp old = Timestamp.from(Instant.now().minus(Duration.ofDays(61)));
        jdbc.update("update notifications set created_at = ?, read_at = ? where id = ?", old, old, ids.get(0));
        jdbc.update("update notifications set created_at = ? where id = ?", old, ids.get(1));
        jdbc.update("update notifications set read_at = now() where id = ?", ids.get(2));
        jdbc.update("update notifications set created_at = ? where id = ?",
                Timestamp.from(Instant.now().minus(Duration.ofDays(181))), ids.get(3));

        service.purgeExpired();

        assertThat(repository.findAllById(ids)).extracting(Notification::getTitle)
                .containsExactlyInAnyOrder("Veche necitită", "Nouă citită");
    }

    @Test
    void anonymousIsA401() throws Exception {
        mockMvc.perform(get("/api/notifications").with(anonymous())).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/notifications/unread-count").with(anonymous())).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/notifications/1/read").with(anonymous()).with(csrf()))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/notifications/read-all").with(anonymous()).with(csrf()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void anAccountNotYetActiveIsForbidden() throws Exception {
        mockMvc.perform(get("/api/notifications/unread-count").with(user(ana.getEmail()).roles("STUDENT")))
                .andExpect(status().isForbidden());
    }

    @Test
    void anAccountWaitingForApprovalRingsTheBellOfEveryActiveAdminOnly() throws Exception {
        String stamp = String.valueOf(System.nanoTime());
        User admin = new User("admin-" + stamp + "@scoala.ro", "Admin", Role.ADMIN);
        org.springframework.test.util.ReflectionTestUtils.setField(admin, "status", ro.mathlms.user.AccountStatus.ACTIVE);
        admin = userRepository.save(admin);
        User newcomer = userRepository.save(User.registerLocal("nou-" + stamp + "@scoala.ro", "Elev Nou", "HASH",
                Role.STUDENT));
        newcomer.verifyEmail();
        User waiting = userRepository.save(newcomer);

        tx.executeWithoutResult(s -> service.accountWaiting(waiting));
        tx.executeWithoutResult(s -> service.accountWaiting(ana)); // not waiting for approval: nothing

        JsonNode adminBell = list(admin);
        assertThat(adminBell).hasSize(1);
        assertThat(adminBell.get(0).get("type").asString()).isEqualTo("ACCOUNT_PENDING");
        assertThat(adminBell.get(0).get("link").asString()).isEqualTo("/admin/students");
        assertThat(adminBell.get(0).get("body").asString()).contains("Elev Nou");
        assertThat(unread(ana)).isZero();
    }
}
