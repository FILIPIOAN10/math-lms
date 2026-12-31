package ro.mathlms.quiz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.gdpr.GdprExportService;
import ro.mathlms.storage.StorageProperties;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.is;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The teacher's spoken comment (V139), over HTTP on real Postgres: who hears it, when, and what is left on the disk. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class VoiceNoteIntegrationTest {

    private static final RequestPostProcessor TEACHER = user("prof-voce@scoala.ro").roles("ADMIN");

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository users;
    @Autowired private QuizRepository quizzes;
    @Autowired private QuizItemRepository items;
    @Autowired private QuizAttemptRepository attempts;
    @Autowired private ItemResponseRepository responses;
    @Autowired private QuizAdminService admin;
    @Autowired private GdprExportService export;
    @Autowired private StorageProperties storage;

    private User student;
    private User other;
    private Quiz quiz;
    private QuizItem open;
    private long attemptId;

    @BeforeEach
    void aPaperHandedIn() {
        String stamp = String.valueOf(System.nanoTime());
        student = users.save(new User("elev-voce-" + stamp + "@scoala.ro", "Ana", Role.STUDENT));
        other = users.save(new User("altul-voce-" + stamp + "@scoala.ro", "Altul", Role.STUDENT));
        quiz = new Quiz("Teză " + stamp, null);
        quiz.publish();
        quiz = quizzes.save(quiz);
        open = items.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "Rezolvă", 10, null));
        QuizAttempt attempt = new QuizAttempt(quiz, student);
        attempt.submit();
        attemptId = attempts.save(attempt).getId();
    }

    @Test
    void theStudentHearsItOnlyAfterTheFinalGrade() throws Exception {
        record("unu").andExpect(status().isNoContent());

        mockMvc.perform(get(teacherPath()).with(TEACHER)).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.parseMediaType("audio/webm")))
                .andExpect(header().string("Cache-Control", "no-store")).andExpect(content().bytes(webm("unu")));
        mockMvc.perform(get("/api/admin/quiz/attempts/" + attemptId).with(TEACHER))
                .andExpect(jsonPath("$.items[0].teacherAudio", is(true)));
        mockMvc.perform(get(studentPath()).with(as(student))).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/quiz/attempts/" + attemptId + "/result").with(as(student)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].teacherAudio", is(false)));

        finishGrading();
        mockMvc.perform(get(studentPath()).with(as(student))).andExpect(status().isOk())
                .andExpect(content().bytes(webm("unu")));
        mockMvc.perform(get("/api/quiz/attempts/" + attemptId + "/result").with(as(student)))
                .andExpect(jsonPath("$.items[0].teacherAudio", is(true)));
        mockMvc.perform(get(studentPath()).with(as(other))).andExpect(status().isNotFound());
        mockMvc.perform(get(teacherPath()).with(as(student))).andExpect(status().isForbidden());

        // the export has it too, and a paper with its final grade takes no other recording
        assertThat(exported()).contains("audio/" + key());
        record("doi").andExpect(status().isBadRequest());
        mockMvc.perform(delete(teacherPath()).with(TEACHER).with(csrf())).andExpect(status().isBadRequest());
    }

    @Test
    void anotherRecordingTakesThePlaceOfTheFirstAndDeletingLeavesNoFile() throws Exception {
        mockMvc.perform(delete(teacherPath()).with(TEACHER).with(csrf())).andExpect(status().isNotFound());
        record("unu");
        String first = key();
        assertThat(fileOf(first)).exists();
        record("doi").andExpect(status().isNoContent());
        String second = key();
        assertThat(fileOf(first)).doesNotExist();
        assertThat(fileOf(second)).exists();

        mockMvc.perform(delete(teacherPath()).with(TEACHER).with(csrf())).andExpect(status().isNoContent());
        assertThat(fileOf(second)).doesNotExist();
        mockMvc.perform(get(teacherPath()).with(TEACHER)).andExpect(status().isNotFound());
    }

    @Test
    void whatIsNoRecordingIsRefusedAndDeletingTheTestTakesTheFileAlong() throws Exception {
        send("<html>".getBytes(StandardCharsets.UTF_8)).andExpect(status().isBadRequest());
        assertThat(responses.findByAttemptIdAndItemId(attemptId, open.getId())).isEmpty();

        record("unu");
        String stored = key();
        admin.deleteQuiz(quiz.getId(), true, false);
        assertThat(fileOf(stored)).doesNotExist();
    }

    private void finishGrading() throws Exception {
        mockMvc.perform(put("/api/admin/quiz/attempts/" + attemptId + "/responses/" + open.getId() + "/grade").with(TEACHER)
                .with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"points\":7}")).andExpect(status().is2xxSuccessful());
        mockMvc.perform(post("/api/admin/quiz/attempts/" + attemptId + "/mark-graded").with(TEACHER).with(csrf()))
                .andExpect(status().is2xxSuccessful());
    }

    private ResultActions record(String said) throws Exception {
        return send(webm(said));
    }

    private ResultActions send(byte[] recording) throws Exception {
        return mockMvc.perform(multipart(HttpMethod.PUT, teacherPath())
                .file(new MockMultipartFile("file", "voce", "audio/webm", recording)).with(TEACHER).with(csrf()));
    }

    private static byte[] webm(String said) {
        return ("\u001A\u0045\u00DF\u00A3\u009FB\u0082\u0084webm" + said).getBytes(StandardCharsets.ISO_8859_1);
    }

    private String key() {
        return responses.findByAttemptIdAndItemId(attemptId, open.getId()).orElseThrow().getTeacherAudioKey();
    }

    private Path fileOf(String key) {
        return Path.of(storage.teacherAudioDir(), key);
    }

    private List<String> exported() throws Exception {
        List<String> names = new ArrayList<>();
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(export.exportZip(student.getEmail())))) {
            for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
                names.add(entry.getName());
            }
        }
        return names;
    }

    private String teacherPath() {
        return "/api/admin/quiz/attempts/" + attemptId + "/responses/" + open.getId() + "/audio";
    }

    private String studentPath() {
        return "/api/quiz/attempts/" + attemptId + "/responses/" + open.getId() + "/audio";
    }

    private static RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_STUDENT"), new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }
}
