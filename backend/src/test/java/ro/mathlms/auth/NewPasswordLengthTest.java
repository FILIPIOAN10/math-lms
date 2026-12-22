package ro.mathlms.auth;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.util.List;
import java.util.function.Function;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.params.provider.Arguments.arguments;

/**
 * BCrypt takes 72 bytes and throws on more, which reached the person as a 500. Every request that sets a password
 * refuses it first, counting bytes as BCrypt does: „ș” is two of them.
 */
class NewPasswordLengthTest {

    private static final Validator VALIDATOR = Validation.buildDefaultValidatorFactory().getValidator();
    private static final BCryptPasswordEncoder BCRYPT = new BCryptPasswordEncoder(4);

    private static final List<String> LONGEST = List.of("a".repeat(72), "ș".repeat(36));
    private static final List<String> TOO_LONG = List.of("a".repeat(73), "ș".repeat(36) + "a", "ș".repeat(40));

    static Stream<Arguments> requestsThatSetAPassword() {
        return Stream.of(
                request("register", p -> new RegisterRequest("ana@scoala.ro", "Ana Pop", p, "invitatie")),
                request("reset", p -> new ResetPasswordRequest("token", p)),
                request("change", p -> new ChangePasswordRequest("parola-veche", p)));
    }

    private static Arguments request(String name, Function<String, Object> withPassword) {
        return arguments(name, withPassword);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("requestsThatSetAPassword")
    void aPasswordBcryptWouldThrowOnIsRefusedFirst(String name, Function<String, Object> withPassword) {
        for (String password : TOO_LONG) {
            assertThatThrownBy(() -> BCRYPT.encode(password)).isInstanceOf(IllegalArgumentException.class);
            assertThat(problems(withPassword.apply(password))).containsExactly("Parola e prea lungă");
        }
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("requestsThatSetAPassword")
    void theLongestPasswordBcryptTakesIsAccepted(String name, Function<String, Object> withPassword) {
        for (String password : LONGEST) {
            assertThatCode(() -> BCRYPT.encode(password)).doesNotThrowAnyException();
            assertThat(problems(withPassword.apply(password))).isEmpty();
        }
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("requestsThatSetAPassword")
    void aMissingOrShortPasswordIsRefusedAsBefore(String name, Function<String, Object> withPassword) {
        assertThat(problems(withPassword.apply(null))).hasSize(1);
        assertThat(problems(withPassword.apply("scurt"))).hasSize(1);
    }

    private static List<String> problems(Object request) {
        return VALIDATOR.validate(request).stream().map(ConstraintViolation::getMessage).toList();
    }
}
