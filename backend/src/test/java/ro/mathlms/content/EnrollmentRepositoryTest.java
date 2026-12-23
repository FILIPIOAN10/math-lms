package ro.mathlms.content;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.dao.DataIntegrityViolationException;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import ro.mathlms.TestImages;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers
class EnrollmentRepositoryTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres =
            new PostgreSQLContainer(TestImages.POSTGRES);

    @Autowired
    private EnrollmentRepository enrollmentRepository;

    @Autowired
    private SchoolClassRepository schoolClassRepository;

    @Autowired
    private UserRepository userRepository;

    private User student(String email) {
        return userRepository.save(new User(email, "Elev " + email, Role.STUDENT));
    }

    @Test
    void findsEnrollmentsByClassAndByStudent() {
        SchoolClass ninth = schoolClassRepository.save(new SchoolClass("Clasa a 9-a", null));
        SchoolClass tenth = schoolClassRepository.save(new SchoolClass("Clasa a 10-a", null));
        User ana = student("ana@scoala.ro");
        User dan = student("dan@scoala.ro");
        enrollmentRepository.save(new Enrollment(ana, ninth));
        enrollmentRepository.save(new Enrollment(dan, ninth));
        enrollmentRepository.save(new Enrollment(ana, tenth));

        List<Enrollment> ninthRoster = enrollmentRepository.findBySchoolClassId(ninth.getId());
        List<Enrollment> anaClasses = enrollmentRepository.findByStudentId(ana.getId());

        assertThat(ninthRoster).extracting(e -> e.getStudent().getId())
                .containsExactlyInAnyOrder(ana.getId(), dan.getId());
        assertThat(anaClasses).extracting(e -> e.getSchoolClass().getId())
                .containsExactlyInAnyOrder(ninth.getId(), tenth.getId());
    }

    @Test
    void enforcesOneEnrollmentPerStudentAndClass() {
        SchoolClass ninth = schoolClassRepository.save(new SchoolClass("Clasa a 9-a", null));
        User ana = student("ana@scoala.ro");
        enrollmentRepository.saveAndFlush(new Enrollment(ana, ninth));

        assertThatThrownBy(() ->
                enrollmentRepository.saveAndFlush(new Enrollment(ana, ninth)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void studentsClassesComeBackOrderedByNameAndOnlyTheirOwn() {
        SchoolClass tenth = schoolClassRepository.save(new SchoolClass("Clasa a 10-a", null));
        SchoolClass ninth = schoolClassRepository.save(new SchoolClass("Clasa a 9-a", null));
        SchoolClass eighth = schoolClassRepository.save(new SchoolClass("Clasa a 8-a", null));
        User ana = student("ana@scoala.ro");
        User dan = student("dan@scoala.ro");
        enrollmentRepository.save(new Enrollment(ana, tenth));
        enrollmentRepository.save(new Enrollment(ana, ninth));
        enrollmentRepository.save(new Enrollment(dan, eighth));

        List<Enrollment> anaClasses = enrollmentRepository.findByStudentIdFetchClass(ana.getId());

        assertThat(anaClasses).extracting(e -> e.getSchoolClass().getName())
                .containsExactly("Clasa a 10-a", "Clasa a 9-a");
    }

    @Test
    void classIdsOfAStudentAreEmptyWhenNotEnrolledAnywhere() {
        SchoolClass ninth = schoolClassRepository.save(new SchoolClass("Clasa a 9-a", null));
        User ana = student("ana@scoala.ro");
        User dan = student("dan@scoala.ro");
        enrollmentRepository.save(new Enrollment(ana, ninth));

        assertThat(enrollmentRepository.findClassIdsByStudentId(ana.getId())).containsExactly(ninth.getId());
        assertThat(enrollmentRepository.findClassIdsByStudentId(dan.getId())).isEmpty();
    }

    @Test
    void aParentsChildrenClassesAreFoundOnceEachAndOrderedByName() {
        SchoolClass tenth = schoolClassRepository.save(new SchoolClass("Clasa a 10-a", null));
        SchoolClass ninth = schoolClassRepository.save(new SchoolClass("Clasa a 9-a", null));
        SchoolClass eighth = schoolClassRepository.save(new SchoolClass("Clasa a 8-a", null));
        User maria = userRepository.save(new User("maria@scoala.ro", "Maria", Role.PARENT));
        User ana = student("ana@scoala.ro");
        User dan = student("dan@scoala.ro");
        User outsider = student("alt@scoala.ro");
        ana.linkParent(maria);
        dan.linkParent(maria);
        enrollmentRepository.save(new Enrollment(ana, ninth));
        enrollmentRepository.save(new Enrollment(dan, ninth)); // same class twice -> listed once
        enrollmentRepository.save(new Enrollment(dan, tenth));
        enrollmentRepository.save(new Enrollment(outsider, eighth)); // not Maria's child

        assertThat(enrollmentRepository.findClassesOfChildrenOf(maria.getId()))
                .extracting(SchoolClass::getName).containsExactly("Clasa a 10-a", "Clasa a 9-a");
        assertThat(enrollmentRepository.childAttends(maria.getId(), ninth.getId())).isTrue();
        assertThat(enrollmentRepository.childAttends(maria.getId(), eighth.getId())).isFalse();
    }

    @Test
    void existsByStudentAndClassReflectsPersistedRows() {
        SchoolClass ninth = schoolClassRepository.save(new SchoolClass("Clasa a 9-a", null));
        User ana = student("ana@scoala.ro");
        enrollmentRepository.saveAndFlush(new Enrollment(ana, ninth));

        assertThat(enrollmentRepository
                .existsByStudentIdAndSchoolClassId(ana.getId(), ninth.getId())).isTrue();
        assertThat(enrollmentRepository.attends(ana.getId(), ninth.getId())).isTrue();
    }

    /** What a student and a parent may see is asked with these; the class's own list keeps everybody. */
    @Test
    void nobodyAttendsAClassInTheArchiveButItsListStays() {
        SchoolClass last = schoolClassRepository.save(new SchoolClass("7A", null));
        SchoolClass now = schoolClassRepository.save(new SchoolClass("8A", null));
        User teacher = userRepository.save(new User("prof@scoala.ro", "Prof", Role.TEACHER));
        last.assignTeacher(teacher.getId());
        User maria = userRepository.save(new User("maria@scoala.ro", "Maria", Role.PARENT));
        User ana = student("ana@scoala.ro");
        User dan = student("dan@scoala.ro");
        ana.linkParent(maria);
        enrollmentRepository.save(new Enrollment(ana, last));
        enrollmentRepository.save(new Enrollment(ana, now));
        enrollmentRepository.save(new Enrollment(dan, last));
        assertThat(enrollmentRepository.studentHasTeacher(ana.getId(), teacher.getId())).isTrue();
        assertThat(enrollmentRepository.hasOnlyArchivedClasses(dan.getId())).isFalse();

        last.archive("7A (2025–2026)", Instant.parse("2026-06-20T09:00:00Z"));
        schoolClassRepository.flush();

        assertThat(enrollmentRepository.attends(ana.getId(), last.getId())).isFalse();
        assertThat(enrollmentRepository.attends(ana.getId(), now.getId())).isTrue();
        assertThat(enrollmentRepository.childAttends(maria.getId(), last.getId())).isFalse();
        assertThat(enrollmentRepository.findClassIdsByStudentId(ana.getId())).containsExactly(now.getId());
        assertThat(enrollmentRepository.findByStudentIdFetchClass(ana.getId()))
                .extracting(e -> e.getSchoolClass().getName()).containsExactly("8A");
        assertThat(enrollmentRepository.findClassesOfChildrenOf(maria.getId()))
                .extracting(SchoolClass::getName).containsExactly("8A");
        assertThat(enrollmentRepository.findAllStudentClasses())
                .extracting(EnrollmentRepository.StudentClassRow::getClassName).containsExactly("8A");
        assertThat(enrollmentRepository.findStudentClassesOf(List.of(ana.getId(), dan.getId())))
                .extracting(EnrollmentRepository.StudentClassRow::getClassName).containsExactly("8A");
        assertThat(enrollmentRepository.studentHasTeacher(ana.getId(), teacher.getId())).isFalse();
        assertThat(enrollmentRepository.studentHasOrHadTeacher(ana.getId(), teacher.getId())).isTrue();
        assertThat(enrollmentRepository.hasOnlyArchivedClasses(dan.getId())).isTrue();
        assertThat(enrollmentRepository.hasOnlyArchivedClasses(ana.getId())).isFalse();
        assertThat(enrollmentRepository.hasOnlyArchivedClasses(maria.getId())).as("never in a class").isFalse();

        assertThat(enrollmentRepository.findBySchoolClassIdFetchStudent(last.getId())).hasSize(2);
        assertThat(enrollmentRepository.existsByStudentIdAndSchoolClassId(ana.getId(), last.getId())).isTrue();
    }
}
