package ro.mathlms.messaging;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The teacher's messaging settings without a database: the 120-character note, who may have them, unknown accounts. */
class MessagingSettingsServiceTest {

    private final UserRepository users = mock(UserRepository.class);
    private final MessagingSettingsService service = new MessagingSettingsService(users);

    private User account(String email, Role role) {
        User user = new User(email, "Nume", role);
        when(users.findByEmail(email)).thenReturn(Optional.of(user));
        return user;
    }

    @Test
    void aNoteOfExactly120CharactersIsKeptStrippedAnd121IsRefused() {
        account("prof@scoala.ro", Role.TEACHER);
        String max = "x".repeat(120);

        var saved = service.update("prof@scoala.ro", new MessagingDtos.MessagingSettings(true, true, "  " + max + "  "));
        assertThat(saved.officeHoursNote()).isEqualTo(max);
        assertThat(saved.parentsOfficeHoursOnly()).isTrue();

        assertThatThrownBy(() -> service.update("prof@scoala.ro",
                new MessagingDtos.MessagingSettings(true, true, max + "y")))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
        assertThat(service.get("prof@scoala.ro").officeHoursNote()).isEqualTo(max); // the refused one changed nothing
    }

    @Test
    void noNoteClearsIt() {
        account("prof@scoala.ro", Role.TEACHER);
        service.update("prof@scoala.ro", new MessagingDtos.MessagingSettings(true, false, "Joi 14-15"));

        var cleared = service.update("prof@scoala.ro", new MessagingDtos.MessagingSettings(false, false, null));

        assertThat(cleared.officeHoursNote()).isNull();
        assertThat(cleared.messagesFromParents()).isFalse();
    }

    @Test
    void anAdminHasThemAndAStudentOrParentIsForbidden() {
        account("admin@scoala.ro", Role.ADMIN);
        account("elev@scoala.ro", Role.STUDENT);
        account("parinte@scoala.ro", Role.PARENT);

        assertThat(service.get("admin@scoala.ro")).isNotNull();
        for (String email : new String[]{"elev@scoala.ro", "parinte@scoala.ro"}) {
            assertThatThrownBy(() -> service.get(email)).isInstanceOfSatisfying(ResponseStatusException.class,
                    e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN));
        }
    }

    @Test
    void anUnknownAccountIsNotFound() {
        when(users.findByEmail("nimeni@scoala.ro")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.get("nimeni@scoala.ro"))
                .isInstanceOf(ro.mathlms.auth.UserNotFoundException.class);
    }
}
