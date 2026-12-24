package ro.mathlms.consent;

import org.springframework.stereotype.Component;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/** The classes a student attends now: their names for the parent's email, their teachers for the bell. */
@Component
class StudentClasses {

    private final EnrollmentRepository enrollments;
    private final UserRepository users;

    StudentClasses(EnrollmentRepository enrollments, UserRepository users) {
        this.enrollments = enrollments;
        this.users = users;
    }

    List<String> namesOf(Long studentId) {
        return of(studentId).stream().map(SchoolClass::getName).toList();
    }

    /** The teachers who own the student's classes; the admins for a student without any. */
    List<User> teachersOf(Long studentId) {
        Set<Long> ids = of(studentId).stream().map(SchoolClass::getTeacherId).filter(Objects::nonNull)
                .collect(Collectors.toSet());
        List<User> teachers = users.findAllById(ids).stream().filter(teacher -> !teacher.isErased()).toList();
        return teachers.isEmpty() ? admins() : teachers;
    }

    List<User> admins() {
        return users.findByRoleAndStatusAndErasedFalse(Role.ADMIN, AccountStatus.ACTIVE);
    }

    private List<SchoolClass> of(Long studentId) {
        return enrollments.findByStudentIdFetchClass(studentId).stream().map(Enrollment::getSchoolClass).toList();
    }
}
