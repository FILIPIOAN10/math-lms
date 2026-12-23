package ro.mathlms.content;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

/** „An școlar nou”: the classes that end now, each with the name of next year's class for the same students. */
public record SchoolYearRequest(@NotEmpty @Size(max = 500) List<@Valid Move> classes) {

    /** {@code nextName} null = no class follows (they finished school); a blank one is a mistake, not a null. */
    public record Move(@NotNull Long classId,
                       @Size(max = SchoolYear.MAX_NAME) @Pattern(regexp = "(?s).*\\S.*") String nextName) {
    }
}
