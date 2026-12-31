package ro.mathlms.gamification;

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
import ro.mathlms.gamification.MentalMathRecords.Level;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** „Calcul rapid" on real Postgres: one record per level, never lowered, seen only by its student. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class MentalMathIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private MentalMathRecords records;
    @Autowired private UserRepository users;
    @Autowired private JdbcTemplate jdbc;

    private User ana;
    private User dan;

    @BeforeEach
    void setUp() {
        long stamp = System.nanoTime();
        ana = users.save(new User("ana.mm" + stamp + "@scoala.ro", "Ana", Role.STUDENT));
        dan = users.save(new User("dan.mm" + stamp + "@scoala.ro", "Dan", Role.STUDENT));
    }

    private static RequestPostProcessor as(User user) {
        return user(user.getEmail()).authorities(() -> "ROLE_" + user.getRole().name(), () -> "STATUS_ACTIVE");
    }

    private ResultActions play(User who, String level, int correct) throws Exception {
        return mockMvc.perform(post("/api/student/mental-math").with(as(who)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"level\":\"" + level + "\",\"correct\":" + correct + "}"));
    }

    @Test
    void theRecordGoesUpAndNeverDown() throws Exception {
        play(ana, "FRACTIONS", 7).andExpect(status().isOk()).andExpect(jsonPath("$[0].best").value(7));
        jdbc.update("UPDATE mental_math_best SET played_on = DATE '2026-01-05' WHERE student_id = ?", ana.getId());
        play(ana, "FRACTIONS", 7).andExpect(jsonPath("$[0].best").value(7)).andExpect(jsonPath("$[0].playedOn").value("2026-01-05"));
        play(ana, "FRACTIONS", 3).andExpect(jsonPath("$[0].best").value(7));
        play(ana, "FRACTIONS", 12).andExpect(jsonPath("$[0].best").value(12));
        assertThat(records.of(ana.getId())).singleElement().satisfies(r -> {
            assertThat(r.level()).isEqualTo(Level.FRACTIONS);
            assertThat(r.playedOn()).isAfter(LocalDate.of(2026, 1, 5));
        });
    }

    @Test
    void eachLevelAndEachStudentHaveTheirOwn() throws Exception {
        play(ana, "ADDITION", 20);
        play(ana, "POWERS", 9);
        play(dan, "ADDITION", 5);
        mockMvc.perform(get("/api/student/mental-math").with(as(ana))).andExpect(jsonPath("$.length()").value(2));
        mockMvc.perform(get("/api/student/mental-math").with(as(dan))).andExpect(jsonPath("$[0].best").value(5));
    }

    @Test
    void moreThanAnAnswerASecondIsRefused() throws Exception {
        play(ana, "ADDITION", 61).andExpect(status().isBadRequest());
        play(ana, "ADDITION", -1).andExpect(status().isBadRequest());
        play(ana, "GUESSING", 5).andExpect(status().isBadRequest());
        play(ana, "ADDITION", 60).andExpect(status().isOk());
    }
}
