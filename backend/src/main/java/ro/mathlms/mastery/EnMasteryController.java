package ro.mathlms.mastery;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.mastery.EnMasteryService.EnChapterMasteryDto;
import ro.mathlms.mastery.EnMasteryService.EnClassMasteryDto;
import ro.mathlms.parent.ParentAccessException;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;

/**
 * The map of EN chapters (stage 4) for everyone who may see it: the student's own, their parent's view (their own
 * child only - the same 403 as the rest of the parent API), and the teacher's, per student and per class.
 */
@RestController
public class EnMasteryController {

    private final EnMasteryService service;
    private final EnPredictionService predictionService;
    private final UserRepository userRepository;
    private final TeacherScope scope;

    public EnMasteryController(EnMasteryService service, EnPredictionService predictionService,
                               UserRepository userRepository, TeacherScope scope) {
        this.service = service;
        this.predictionService = predictionService;
        this.userRepository = userRepository;
        this.scope = scope;
    }

    @GetMapping("/api/quiz/en-mastery")
    @PreAuthorize("hasRole('STUDENT')")
    public List<EnChapterMasteryDto> mine(Authentication auth) {
        User student = userRepository.findByEmail(auth.getName())
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return service.forStudent(student);
    }

    /** „La ce stau prost?": the student's weakest EN chapters, from their own answers only. */
    @GetMapping("/api/quiz/weak-spots")
    @PreAuthorize("hasRole('STUDENT')")
    public List<EnMasteryService.WeakSpotDto> weakSpots(Authentication auth) {
        User student = userRepository.findByEmail(auth.getName())
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return service.weakSpots(student);
    }

    @GetMapping("/api/parent/children/{studentId}/en-mastery")
    @PreAuthorize("hasRole('PARENT')")
    public List<EnChapterMasteryDto> child(@PathVariable Long studentId, Authentication auth) {
        User parent = userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new ParentAccessException("Contul de părinte nu există."));
        User child = userRepository.findByIdAndParentId(studentId, parent.getId())
                .orElseThrow(() -> new ParentAccessException("Acesta nu e copilul tău."));
        return service.forStudent(child);
    }

    /** The same „La ce stau prost?" list, for a parent's own child: the app's one "start here" order. */
    @GetMapping("/api/parent/children/{studentId}/weak-spots")
    @PreAuthorize("hasRole('PARENT')")
    public List<EnMasteryService.WeakSpotDto> childWeakSpots(@PathVariable Long studentId, Authentication auth) {
        User parent = userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new ParentAccessException("Contul de părinte nu există."));
        User child = userRepository.findByIdAndParentId(studentId, parent.getId())
                .orElseThrow(() -> new ParentAccessException("Acesta nu e copilul tău."));
        return service.weakSpots(child);
    }

    @GetMapping("/api/admin/students/{studentId}/en-mastery")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<EnChapterMasteryDto> student(@PathVariable Long studentId) {
        scope.requireStudent(studentId);
        User student = userRepository.findById(studentId)
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return service.forStudent(student);
    }

    /** „Ce are de îmbunătățit": the same weakest EN chapters, on the teacher's page of one student. */
    @GetMapping("/api/admin/students/{studentId}/weak-spots")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<EnMasteryService.WeakSpotDto> studentWeakSpots(@PathVariable Long studentId) {
        scope.requireStudent(studentId);
        User student = userRepository.findById(studentId)
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return service.weakSpots(student);
    }

    @GetMapping("/api/admin/classes/{classId}/en-mastery")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public EnClassMasteryDto forClass(@PathVariable Long classId) {
        scope.requireClass(classId);
        return service.forClass(classId);
    }

    /** „Ce notă iei la EN?": the student's own estimate. */
    @GetMapping("/api/quiz/en-prediction")
    @PreAuthorize("hasRole('STUDENT')")
    public EnPrediction myPrediction(Authentication auth) {
        User student = userRepository.findByEmail(auth.getName())
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return predictionService.predict(student);
    }

    @GetMapping("/api/parent/children/{studentId}/en-prediction")
    @PreAuthorize("hasRole('PARENT')")
    public EnPrediction childPrediction(@PathVariable Long studentId, Authentication auth) {
        User parent = userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new ParentAccessException("Contul de părinte nu există."));
        User child = userRepository.findByIdAndParentId(studentId, parent.getId())
                .orElseThrow(() -> new ParentAccessException("Acesta nu e copilul tău."));
        return predictionService.predict(child);
    }

    @GetMapping("/api/admin/students/{studentId}/en-prediction")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public EnPrediction studentPrediction(@PathVariable Long studentId) {
        scope.requireStudent(studentId);
        User student = userRepository.findById(studentId)
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return predictionService.predict(student);
    }
}
