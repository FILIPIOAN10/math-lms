package ro.mathlms.quiz;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.util.List;

/** „Întrebarea asta e greșită": a student says it from their result; the teacher reads and closes them on Acasă. */
@RestController
public class ItemFlagController {

    public record FlagRequest(@NotNull ItemFlags.Reason reason, @Size(max = ItemFlags.MAX_NOTE) String note) {
    }

    private final ItemFlags flags;
    private final UserRepository users;
    private final TeacherScope scope;
    private final Clock clock;

    public ItemFlagController(ItemFlags flags, UserRepository users, TeacherScope scope, Clock clock) {
        this.flags = flags;
        this.users = users;
        this.scope = scope;
        this.clock = clock;
    }

    /** Only a question of a test the student handed in: any other is „not found", whether it exists or not. */
    @PostMapping("/api/quiz/items/{itemId}/flag")
    @PreAuthorize("hasRole('STUDENT')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void flag(@PathVariable Long itemId, @Valid @RequestBody FlagRequest request, Authentication auth) {
        Long student = users.findIdByEmail(auth.getName())
                .orElseThrow(() -> new UserNotFoundException("No account for " + auth.getName()));
        if (!flags.mayFlag(itemId, student)) {
            throw new QuizNotFoundException("QuizItem", itemId);
        }
        String note = request.note() == null || request.note().isBlank() ? null : request.note().strip();
        flags.add(itemId, student, request.reason(), note, clock.instant());
    }

    /** The teacher's flagged questions (every one for an ADMIN). */
    @GetMapping("/api/admin/item-flags")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<ItemFlags.FlaggedItemDto> pending() {
        return flags.pending(scope.restricted() ? scope.currentUserId() : null);
    }

    @DeleteMapping("/api/admin/item-flags/{itemId}")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void dismiss(@PathVariable Long itemId) {
        scope.requireQuizItem(itemId);
        flags.dismiss(itemId);
    }
}
