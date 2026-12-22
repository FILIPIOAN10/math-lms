package ro.mathlms.auth;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.nio.charset.StandardCharsets;

/**
 * A new password BCrypt can hash: at most 72 bytes in UTF-8, where „ș” takes two. On a longer one it throws: a 500, and
 * for a reset the link is spent by then. The forms check the same limit: frontend lib/password.ts.
 */
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = FitsBcrypt.Validator.class)
public @interface FitsBcrypt {

    int MAX_BYTES = 72;

    String message() default "Parola e prea lungă";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    /** A missing password passes: refusing it is {@code @NotBlank}'s job. */
    class Validator implements ConstraintValidator<FitsBcrypt, String> {

        @Override
        public boolean isValid(String password, ConstraintValidatorContext context) {
            return password == null || password.getBytes(StandardCharsets.UTF_8).length <= MAX_BYTES;
        }
    }
}
