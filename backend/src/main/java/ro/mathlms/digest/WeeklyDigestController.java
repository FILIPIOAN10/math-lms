package ro.mathlms.digest;

import io.jsonwebtoken.JwtException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.auth.UnsubscribeLinks;
import ro.mathlms.parent.ParentService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

/**
 * The newest weekly summary - the student's own, a parent's child's - (204 while there is none yet), and the email's
 * "stop these emails" link, which needs no session: the signed token names the account.
 */
@RestController
public class WeeklyDigestController {

    private final WeeklyDigestService digests;
    private final TeacherDigestService teacherDigests;
    private final UserRepository userRepository;
    private final ParentService parentService;
    private final UnsubscribeLinks unsubscribeLinks;

    public WeeklyDigestController(WeeklyDigestService digests, TeacherDigestService teacherDigests,
                                  UserRepository userRepository,
                                  ParentService parentService, UnsubscribeLinks unsubscribeLinks) {
        this.digests = digests;
        this.teacherDigests = teacherDigests;
        this.userRepository = userRepository;
        this.parentService = parentService;
        this.unsubscribeLinks = unsubscribeLinks;
    }

    @GetMapping("/api/student/digest/latest")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<WeeklyDigestDto> mine(Authentication auth) {
        User me = userRepository.findByEmail(auth.getName()).filter(u -> u.getRole() == Role.STUDENT).orElseThrow();
        return digests.latest(me.getId()).map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    @GetMapping("/api/parent/children/{studentId}/digest/latest")
    @PreAuthorize("hasRole('PARENT')")
    public ResponseEntity<WeeklyDigestDto> child(@PathVariable Long studentId, Authentication auth) {
        User child = parentService.ownChild(auth.getName(), studentId);
        return digests.latest(child.getId()).map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** „Săptămâna trecută” on the teacher's home page. */
    @GetMapping("/api/admin/digest/latest")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<TeacherDigestDto> teacher(Authentication auth) {
        User me = userRepository.findByEmail(auth.getName()).orElseThrow();
        return teacherDigests.latest(me.getId()).map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** 204 = the emails are off now (again is fine); a bad or expired link is a 400 with the reason. */
    @PostMapping("/api/public/digest/unsubscribe")
    @Transactional
    public ResponseEntity<String> unsubscribe(@RequestParam String token) {
        String email;
        try {
            email = unsubscribeLinks.emailOf(token);
        } catch (JwtException | IllegalArgumentException e) {
            return ResponseEntity.badRequest().body("Linkul nu mai e valabil. Poți opri emailurile din Contul meu.");
        }
        userRepository.findByEmail(email).ifPresent(u -> u.setWeeklyDigestEnabled(false));
        return ResponseEntity.noContent().build();
    }
}
