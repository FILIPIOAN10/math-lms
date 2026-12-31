package ro.mathlms.gamification;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.gamification.MentalMathRecords.Level;
import ro.mathlms.gamification.MentalMathRecords.RecordDto;
import ro.mathlms.user.UserRepository;

import java.util.List;

/** „Calcul rapid": the signed-in student's records. */
@RestController
@PreAuthorize("hasRole('STUDENT')")
public class MentalMathController {

    /** One minute played: how many answers were right. */
    public record PlayedRequest(@NotNull Level level, @Min(0) @Max(MentalMathRecords.MAX_CORRECT) int correct) {
    }

    private final MentalMathRecords records;
    private final UserRepository users;

    public MentalMathController(MentalMathRecords records, UserRepository users) {
        this.records = records;
        this.users = users;
    }

    @GetMapping("/api/student/mental-math")
    public List<RecordDto> mine(Authentication auth) {
        return records.of(me(auth));
    }

    @PostMapping("/api/student/mental-math")
    public List<RecordDto> played(@Valid @RequestBody PlayedRequest request, Authentication auth) {
        return records.played(me(auth), request.level(), request.correct());
    }

    private Long me(Authentication auth) {
        return users.findIdByEmail(auth.getName()).orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN));
    }
}
