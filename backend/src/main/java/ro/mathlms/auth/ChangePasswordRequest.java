package ro.mathlms.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The current password proves it is really the owner at the keyboard; the new one follows the registration rule. */
public record ChangePasswordRequest(
        @NotBlank(message = "Scrie parola actuală")
        String currentPassword,

        @NotBlank(message = "Scrie parola nouă")
        @Size(min = 8, message = "Parola nouă trebuie să aibă cel puțin 8 caractere")
        @FitsBcrypt
        String newPassword
) {}
