package ro.mathlms.gdpr;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.auth.EmailService;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The outbox handler that builds a queued GDPR export, fed the payload the outbox stores: it builds once and emails once,
 * and a second delivery of the same event (at-least-once outbox) or an export that no longer exists does nothing.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class GdprExportBuildHandlerIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private GdprExportRepository exportRepository;
    @Autowired private GdprExportBuildHandler handler;
    @Autowired private OutboxPayloadCodec codec;
    @MockitoBean private EmailService emailService;

    private User student;

    @BeforeEach
    void setUp() {
        student = User.registerLocal("build." + System.nanoTime() + "@scoala.ro", "Elev Build", "HASH", Role.STUDENT);
        student.verifyEmail();
        student.approve(Role.STUDENT);
        student = userRepository.save(student);
    }

    private GdprExport queued() throws Exception {
        mockMvc.perform(post("/api/users/gdpr/export").with(user(student.getEmail()).authorities(
                        new SimpleGrantedAuthority("ROLE_STUDENT"), new SimpleGrantedAuthority("STATUS_ACTIVE"))).with(csrf()))
                .andExpect(status().isAccepted());
        return exportRepository.findLive(student.getId()).orElseThrow();
    }

    @Test
    void handlesTheGdprBuildEvent() {
        assertThat(handler.eventType()).isEqualTo(OutboxEventTypes.GDPR_EXPORT_BUILD);
    }

    @Test
    void buildsTheQueuedExportOnceEvenWhenTheEventComesTwice() throws Exception {
        GdprExport pending = queued();
        String payload = codec.serialize(new GdprExportPayload(pending.getId()));

        handler.handle(payload);
        handler.handle(payload); // redelivered

        GdprExport built = exportRepository.findById(pending.getId()).orElseThrow();
        assertThat(built.getStatus()).isEqualTo(GdprExport.Status.READY);
        assertThat(built.getArchive()).isNotEmpty();
        verify(emailService, times(1)).sendGdprExportReadyEmail(eq(student.getEmail()), anyString(), anyLong());
    }

    @Test
    void anExportThatNoLongerExistsIsSkipped() {
        handler.handle(codec.serialize(new GdprExportPayload(Long.MAX_VALUE)));

        verify(emailService, never()).sendGdprExportReadyEmail(anyString(), anyString(), anyLong());
    }
}
