package ro.mathlms.monitoring;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** An error the browser met (frontend lib/clientErrors.ts): what broke, on which page. Never who: the app sends no name. */
public record ClientErrorReport(@NotNull Kind kind,
                                @NotBlank @Size(max = 300) String page,
                                @NotBlank @Size(max = 500) String message,
                                @Size(max = 4000) String stack) {

    /** RENDER = the page fell and the person saw the error screen; the other two may have gone unnoticed. */
    public enum Kind {
        RENDER, ERROR, REJECTION
    }
}
