package ro.mathlms.quiz;

import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import ro.mathlms.TestImages;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import static org.assertj.core.api.Assertions.assertThat;

/** The queries that replaced "findAll() then filter in Java": they must pick exactly what the old filters picked. */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers
class QuizRepositoryBankQueriesTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer(TestImages.POSTGRES);

    @Autowired
    private QuizRepository quizzes;

    @Autowired
    private UserRepository users;

    @Autowired
    private EntityManager em;

    private Quiz quiz(String title, Long teacherId, boolean template) {
        Quiz quiz = new Quiz(title, null);
        quiz.ownedBy(teacherId);
        quiz.markTemplate(template);
        return quizzes.save(quiz);
    }

    @Test
    void testsTemplatesAndSimulationsAreSplitInTheDatabase() {
        User prof = users.save(new User("prof@scoala.ro", "Prof", Role.TEACHER));
        User other = users.save(new User("alt@scoala.ro", "Alt", Role.TEACHER));
        Quiz test = quiz("Test", prof.getId(), false);
        Quiz olderTemplate = quiz("Șablon vechi", prof.getId(), true);
        Quiz newerTemplate = quiz("Șablon nou", prof.getId(), true);
        Quiz othersTemplate = quiz("Șablonul altuia", other.getId(), true);
        Quiz simulation = quiz("Simularea 1", prof.getId(), false); // 6.3: one student's paper, never on Teste
        simulation.markSimulation();
        quizzes.save(simulation);
        Quiz ticket = quiz("Bilet de ieșire", prof.getId(), false); // V138: copies, in no list and no bank
        ticket.markExitTicket();
        quizzes.save(ticket);

        assertThat(quizzes.findByTemplateFalseAndSimulationFalseAndExitTicketFalse()).extracting(Quiz::getId).containsExactly(test.getId());
        assertThat(quizzes.findByTemplateTrueOrderByIdDesc()).extracting(Quiz::getId)
                .containsExactly(othersTemplate.getId(), newerTemplate.getId(), olderTemplate.getId());
        assertThat(quizzes.findByTeacherIdAndTemplateTrueOrderByIdDesc(prof.getId())).extracting(Quiz::getId)
                .containsExactly(newerTemplate.getId(), olderTemplate.getId());
        assertThat(quizzes.findIdsByTeacherId(prof.getId()))
                .containsExactlyInAnyOrder(test.getId(), olderTemplate.getId(), newerTemplate.getId(), simulation.getId());
        assertThat(quizzes.findAllIds()).hasSize(5);
    }

    @Test
    void simulationBankIsTheOwnersTestsThatAreNoSimulationsPaper() {
        User prof = users.save(new User("prof@scoala.ro", "Prof", Role.TEACHER));
        User student = users.save(new User("elev@scoala.ro", "Elev", Role.STUDENT));
        Quiz own = quiz("Al profesorului", prof.getId(), false);
        Quiz ownTemplate = quiz("Șablonul profesorului", prof.getId(), true);
        Quiz usedAsSimulation = quiz("Simularea 1", prof.getId(), false);
        usedAsSimulation.markSimulation(); // as the simulation marks the paper it draws (V120 marked the earlier ones)
        quizzes.save(usedAsSimulation);
        Quiz ownerless = quiz("Al nimănui", null, false);
        quiz("Al altcuiva", users.save(new User("alt@scoala.ro", "Alt", Role.TEACHER)).getId(), false);

        QuizAttempt simulation = new QuizAttempt(usedAsSimulation, student);
        simulation.markSimulation(42L);
        em.persist(simulation);
        em.persist(new QuizAttempt(own, student)); // an ordinary attempt does not take a test out of the bank
        em.flush();

        assertThat(quizzes.findSimulationBankIds(prof.getId()))
                .containsExactlyInAnyOrder(own.getId(), ownTemplate.getId());
        // a class without a teacher draws from the tests nobody owns
        assertThat(quizzes.findSimulationBankIds(null)).containsExactly(ownerless.getId());
    }

    @Test
    void findByRoleReturnsOnlyThatRole() {
        User admin = users.save(new User("admin@scoala.ro", "Admin", Role.ADMIN));
        users.save(new User("prof@scoala.ro", "Prof", Role.TEACHER));

        assertThat(users.findByRole(Role.ADMIN)).extracting(User::getId).containsExactly(admin.getId());
    }
}
