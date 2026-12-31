package ro.mathlms.gamification;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.gamification.GamificationDtos.BadgeDto;
import ro.mathlms.gamification.GamificationDtos.DailyGoalDto;
import ro.mathlms.gamification.GamificationDtos.DailyGoalRequest;
import ro.mathlms.gamification.GamificationDtos.GamificationDto;
import ro.mathlms.gamification.GamificationDtos.LeaderboardDto;
import ro.mathlms.gamification.GamificationDtos.LeaderboardSettingDto;
import ro.mathlms.parent.ParentService;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.List;

/**
 * B: the student's badges and daily goal, the optional class leaderboard, the parent's read-only view of the child's
 * badges, and the teacher's leaderboard switch per class.
 */
@RestController
public class GamificationController {

    private final BadgeService badges;
    private final DailyGoalService dailyGoals;
    private final LeaderboardService leaderboards;
    private final UserRepository userRepository;
    private final ParentService parentService;
    private final TeacherScope scope;
    private final YearSummaryService years;

    public GamificationController(BadgeService badges, DailyGoalService dailyGoals, LeaderboardService leaderboards,
                                  UserRepository userRepository, ParentService parentService, TeacherScope scope,
                                  YearSummaryService years) {
        this.badges = badges;
        this.dailyGoals = dailyGoals;
        this.leaderboards = leaderboards;
        this.userRepository = userRepository;
        this.parentService = parentService;
        this.scope = scope;
        this.years = years;
    }

    // --- the student ---

    @GetMapping("/api/student/gamification")
    @PreAuthorize("hasRole('STUDENT')")
    public GamificationDto mine(Authentication auth) {
        User me = student(auth);
        return new GamificationDto(badges.badges(me.getId()), dailyGoals.today(me.getId()));
    }

    /** Picks or changes the daily goal: 5-50 questions or 5-60 minutes, anything else a 400. */
    @PutMapping("/api/student/gamification/daily-goal")
    @PreAuthorize("hasRole('STUDENT')")
    public DailyGoalDto setGoal(@RequestBody DailyGoalRequest request, Authentication auth) {
        return dailyGoals.set(student(auth).getId(), request.kind(), request.target());
    }

    /** The "Insignă nouă" card was shown (204). */
    @PostMapping("/api/student/gamification/badges/seen")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<Void> seen(Authentication auth) {
        badges.markSeen(student(auth).getId());
        return ResponseEntity.noContent().build();
    }

    /** The class leaderboard; 404 while no class of the student has it on. */
    @GetMapping("/api/student/leaderboard")
    @PreAuthorize("hasRole('STUDENT')")
    public LeaderboardDto leaderboard(Authentication auth) {
        return leaderboards.forStudent(student(auth))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Clasamentul nu e pornit."));
    }

    /** „Anul tău în cifre”: since 1 September. */
    @GetMapping("/api/student/year")
    @PreAuthorize("hasRole('STUDENT')")
    public YearSummaryService.YearSummaryDto year(Authentication auth) {
        return years.of(student(auth));
    }

    // --- the parent ---

    @GetMapping("/api/parent/children/{studentId}/year")
    @PreAuthorize("hasRole('PARENT')")
    public YearSummaryService.YearSummaryDto childYear(@PathVariable Long studentId, Authentication auth) {
        return years.of(parentService.ownChild(auth.getName(), studentId));
    }

    @GetMapping("/api/parent/children/{studentId}/badges")
    @PreAuthorize("hasRole('PARENT')")
    public List<BadgeDto> childBadges(@PathVariable Long studentId, Authentication auth) {
        return badges.badges(parentService.ownChild(auth.getName(), studentId).getId());
    }

    // --- the teacher ---

    @GetMapping("/api/admin/classes/{classId}/leaderboard")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public LeaderboardSettingDto setting(@PathVariable Long classId) {
        scope.requireClass(classId);
        return new LeaderboardSettingDto(leaderboards.enabled(classId));
    }

    @PutMapping("/api/admin/classes/{classId}/leaderboard")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public LeaderboardSettingDto toggle(@PathVariable Long classId, @RequestBody LeaderboardSettingDto request) {
        scope.requireClass(classId);
        leaderboards.setEnabled(classId, request.enabled());
        return new LeaderboardSettingDto(leaderboards.enabled(classId));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<String> badRequest(IllegalArgumentException e) {
        return ResponseEntity.badRequest().body(e.getMessage());
    }

    private User student(Authentication auth) {
        return userRepository.findByEmail(auth.getName())
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN));
    }
}
