package ro.mathlms.gdpr;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.mail.MailSendException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.TokenPurpose;
import ro.mathlms.auth.VerificationTokenService;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayInputStream;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * GDPR Art. 15 deferred, on real Postgres + Redis: asking queues the build and returns at once (the link is never in
 * the response); the worker builds the ZIP and emails a single-use link; the link streams it once; asking again while
 * it is built is answered, not queued; erasure takes the archives along.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class GdprExportFlowIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private GdprExportRepository exportRepository;
    @Autowired private GdprExportRequests requests;
    @Autowired private GdprErasureService erasureService;
    @Autowired private VerificationTokenService tokenService;
    @Autowired private GdprExportService exportService;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private ObjectMapper json;
    @Autowired private OutboxPayloadCodec codec;
    @MockitoBean private EmailService emailService;

    private User student;

    @BeforeEach
    void setUp() {
        student = User.registerLocal("export." + System.nanoTime() + "@scoala.ro", "Elev Export", "HASH", Role.STUDENT);
        student.verifyEmail();
        student.approve(Role.STUDENT);
        student = userRepository.save(student);
    }

    private RequestPostProcessor asStudent() {
        return user(student.getEmail()).authorities(
                new SimpleGrantedAuthority("ROLE_STUDENT"), new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private String emailedToken() {
        ArgumentCaptor<String> token = ArgumentCaptor.forClass(String.class);
        verify(emailService, org.mockito.Mockito.atLeastOnce())
                .sendGdprExportReadyEmail(eq(student.getEmail()), token.capture(), anyLong());
        return token.getValue();
    }

    @Test
    void askingQueuesTheBuildAndTheEmailedLinkDownloadsItOnce() throws Exception {
        mockMvc.perform(post("/api/users/gdpr/export").with(asStudent()).with(csrf()))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.outcome").value("QUEUED"));
        // asking again while it is being built: answered, not queued twice
        mockMvc.perform(post("/api/users/gdpr/export").with(asStudent()).with(csrf()))
                .andExpect(jsonPath("$.outcome").value("ALREADY_BUILDING"));
        verify(emailService, never()).sendGdprExportReadyEmail(anyString(), anyString(), anyLong());

        GdprExport pending = exportRepository.findLive(student.getId()).orElseThrow();
        requests.build(pending.getId()); // what the outbox worker does

        byte[] zip = mockMvc.perform(get("/api/public/gdpr/export/download").param("token", emailedToken()))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andReturn().getResponse().getContentAsByteArray();
        try (ZipInputStream entries = new ZipInputStream(new ByteArrayInputStream(zip))) {
            assertThat(entries.getNextEntry()).isNotNull();
        }
        // the same link a second time: gone, with a sentence the person can act on
        mockMvc.perform(get("/api/public/gdpr/export/download").param("token", emailedToken()))
                .andExpect(status().isGone());
        assertThat(exportRepository.findLive(student.getId()).orElseThrow().getDownloadedAt()).isNotNull();

        // once built, asking again emails a fresh link to the same archive
        mockMvc.perform(post("/api/users/gdpr/export").with(asStudent()).with(csrf()))
                .andExpect(jsonPath("$.outcome").value("LINK_RESENT"));
    }

    /** The build is tried a few times; when it never works, asking again must start it again, not wait for it forever. */
    @Test
    void anExportWhoseBuildGaveUpIsBuiltAgainWhenAskedForAgain() throws Exception {
        mockMvc.perform(post("/api/users/gdpr/export").with(asStudent()).with(csrf()))
                .andExpect(jsonPath("$.outcome").value("QUEUED"));
        GdprExport pending = exportRepository.findLive(student.getId()).orElseThrow();
        doThrow(new MailSendException("smtp down")).doNothing().when(emailService)
                .sendGdprExportReadyEmail(anyString(), anyString(), anyLong());
        assertThatThrownBy(() -> requests.build(pending.getId())).isInstanceOf(MailSendException.class);
        assertThat(exportRepository.findLive(student.getId()).orElseThrow().getStatus())
                .isEqualTo(GdprExport.Status.PENDING); // no archive without its email
        assertThat(jdbc.update("update outbox_event set status = 'DEAD' where event_type = 'GDPR_EXPORT_BUILD' and payload = ?",
                buildPayload(pending))).isEqualTo(1); // the last attempt failed too

        mockMvc.perform(post("/api/users/gdpr/export").with(asStudent()).with(csrf()))
                .andExpect(jsonPath("$.outcome").value("QUEUED"));
        mockMvc.perform(post("/api/users/gdpr/export").with(asStudent()).with(csrf()))
                .andExpect(jsonPath("$.outcome").value("ALREADY_BUILDING")); // waiting again: once is enough
        assertThat(jdbc.queryForObject("select count(*) from outbox_event where event_type = 'GDPR_EXPORT_BUILD'"
                + " and status = 'PENDING' and payload = ?", Integer.class, buildPayload(pending))).isEqualTo(1);

        requests.build(pending.getId());

        assertThat(exportRepository.findLive(student.getId()).orElseThrow().getStatus()).isEqualTo(GdprExport.Status.READY);
    }

    private String buildPayload(GdprExport export) {
        return codec.serialize(new GdprExportPayload(export.getId()));
    }

    @Test
    void aForgedLinkIsRefused() throws Exception {
        mockMvc.perform(get("/api/public/gdpr/export/download").param("token", "a.b.c")).andExpect(status().isGone());
    }

    /**
     * The progress reports for the parents (7.4) are about the student too: the ones sent, as the parent got them, and
     * the teacher's comment on one not sent yet. Another student's report stays out.
     */
    @Test
    void theArchiveHoldsTheStudentsProgressReportsSentAndNotYetSent() throws Exception {
        Long classId = jdbc.queryForObject("insert into school_classes (name) values (?) returning id", Long.class,
                "Clasa raport " + student.getId());
        User other = userRepository.save(new User("alt." + System.nanoTime() + "@scoala.ro", "Alt Elev", Role.STUDENT));
        jdbc.update("""
                insert into progress_reports (student_id, school_class_id, period_from, period_to, teacher_comment, data, shared_at)
                values (?, ?, '2026-10-01', '2026-10-31', 'Lucrează constant.', cast('{"average":8.5}' as jsonb),
                        '2026-11-01T10:00:00Z'),
                       (?, ?, '2026-11-01', '2026-11-30', 'Ciornă netrimisă.', null, null),
                       (?, ?, '2026-10-01', '2026-10-31', 'Despre alt elev.', null, null)""",
                student.getId(), classId, student.getId(), classId, other.getId(), classId);

        JsonNode reports;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(exportService.exportZip(student.getEmail())))) {
            assertThat(zip.getNextEntry().getName()).isEqualTo("manifest.json");
            reports = json.readTree(zip.readAllBytes()).get("progressReports");
        }

        assertThat(reports).isNotNull();
        assertThat(reports.size()).isEqualTo(2);
        JsonNode sent = reports.get(0);
        assertThat(sent.get("className").asString()).isEqualTo("Clasa raport " + student.getId());
        assertThat(sent.get("from").asString()).isEqualTo("2026-10-01");
        assertThat(sent.get("teacherComment").asString()).isEqualTo("Lucrează constant.");
        assertThat(sent.get("sharedAt").asString()).isEqualTo("2026-11-01T10:00:00Z");
        assertThat(sent.get("report").get("average").asDouble()).isEqualTo(8.5);
        JsonNode draft = reports.get(1);
        assertThat(draft.get("teacherComment").asString()).isEqualTo("Ciornă netrimisă.");
        assertThat(draft.get("sharedAt").isNull()).isTrue();
    }

    @Test
    void erasureTakesTheArchivesAlong() {
        requests.request(student.getEmail());
        requests.build(exportRepository.findLive(student.getId()).orElseThrow().getId());

        erasureService.confirmErasure(tokenService.generate(student.getEmail(), TokenPurpose.ERASE_ACCOUNT));

        assertThat(exportRepository.findLive(student.getId())).isEmpty();
    }
}
