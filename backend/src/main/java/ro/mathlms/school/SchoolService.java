package ro.mathlms.school;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.CoTeachersOfOtherSchools;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.school.SchoolDtos.ClassTeacherDto;
import ro.mathlms.school.SchoolDtos.MemberDto;
import ro.mathlms.school.SchoolDtos.SchoolDto;
import ro.mathlms.school.SchoolDtos.SchoolQuizDto;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * 7.5: the platform admin's schools, a class's co-teachers, and tests shared with a school. Access to a class or test
 * is checked by {@link TeacherScope} in the controllers; what is checked here is who may be added (an active teacher of
 * the class's school) and what a school member may become.
 */
@Service
public class SchoolService {

    private final NamedParameterJdbcTemplate jdbc;
    private final SchoolClassRepository classRepository;
    private final UserRepository userRepository;
    private final TeacherScope scope;
    private final AuditLog auditLog;
    private final CoTeachersOfOtherSchools coTeachers;

    public SchoolService(NamedParameterJdbcTemplate jdbc, SchoolClassRepository classRepository,
                         UserRepository userRepository, TeacherScope scope, AuditLog auditLog,
                         CoTeachersOfOtherSchools coTeachers) {
        this.coTeachers = coTeachers;
        this.jdbc = jdbc;
        this.classRepository = classRepository;
        this.userRepository = userRepository;
        this.scope = scope;
        this.auditLog = auditLog;
    }

    // --- the platform admin ---

    @Transactional(readOnly = true)
    public List<SchoolDto> schools() {
        return jdbc.query("""
                select s.id, s.name, s.city,
                       (select count(*) from users u where u.school_id = s.id and u.role = 'TEACHER') as teachers,
                       (select count(*) from users u where u.school_id = s.id and u.role = 'PRINCIPAL') as principals,
                       (select count(*) from school_classes c where c.school_id = s.id and c.archived_at is null and not c.demo) as classes
                  from schools s order by s.name, s.id
                """, (rs, n) -> new SchoolDto(rs.getLong("id"), rs.getString("name"), rs.getString("city"),
                rs.getLong("teachers"), rs.getLong("principals"), rs.getLong("classes")));
    }

    @Transactional
    public SchoolDto create(String name, String city) {
        Long id = jdbc.queryForObject("insert into schools (name, city) values (:name, :city) returning id",
                new MapSqlParameterSource("name", name.trim()).addValue("city", blankToNull(city)), Long.class);
        auditLog.record(AuditEvent.of(AuditAction.SCHOOL_CREATED, id, name.trim()));
        return new SchoolDto(id, name.trim(), blankToNull(city), 0, 0, 0);
    }

    @Transactional(readOnly = true)
    public List<MemberDto> members(Long schoolId) {
        requireSchool(schoolId);
        return jdbc.query("""
                select id, full_name, email, role from users
                 where school_id = :school and role in ('TEACHER', 'PRINCIPAL') order by role desc, full_name
                """, new MapSqlParameterSource("school", schoolId),
                (rs, n) -> new MemberDto(rs.getLong("id"), rs.getString("full_name"), rs.getString("email"),
                        Role.valueOf(rs.getString("role"))));
    }

    /**
     * Puts a staff account (a teacher or a principal) in the school as a teacher or a principal. The classes the
     * account owns move with it; co-teachers stay with their own school. Students,
     * parents and admins are refused: a school is for the staff.
     */
    @Transactional
    public void setMember(Long schoolId, String email, Role role) {
        String schoolName = requireSchool(schoolId);
        if (role != Role.TEACHER && role != Role.PRINCIPAL) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Într-o școală se pun profesori sau directori.");
        }
        User user = userRepository.findByEmail(lower(email.trim()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Nu există un cont cu acest email."));
        if (user.getStatus() != AccountStatus.ACTIVE
                || (user.getRole() != Role.TEACHER && user.getRole() != Role.PRINCIPAL)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Doar un cont activ de profesor sau director poate fi pus într-o școală.");
        }
        MapSqlParameterSource params = new MapSqlParameterSource("id", user.getId()).addValue("school", schoolId)
                .addValue("role", role.name());
        jdbc.update("update users set school_id = :school, role = :role where id = :id", params);
        jdbc.update("update school_classes set school_id = :school where teacher_id = :id", params);
        coTeachers.removeAfterMoving(user.getId());
        auditLog.record(AuditEvent.of(AuditAction.SCHOOL_MEMBER_SET, schoolId, schoolName).with(user)
                .details(role == Role.PRINCIPAL ? "director" : "profesor"));
    }

    /** The classes they own stay theirs until an admin hands them over; the ones they only help with do not. */
    @Transactional
    public void removeMember(Long schoolId, Long userId) {
        requireSchool(schoolId);
        int changed = jdbc.update("update users set school_id = null where id = :id and school_id = :school",
                new MapSqlParameterSource("id", userId).addValue("school", schoolId));
        if (changed == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Contul nu e în această școală.");
        }
        coTeachers.removeAfterMoving(userId);
    }

    // --- a class's teachers ---

    @Transactional(readOnly = true)
    public List<ClassTeacherDto> classTeachers(Long classId) {
        SchoolClass schoolClass = requireClass(classId);
        List<ClassTeacherDto> result = new ArrayList<>();
        if (schoolClass.getTeacherId() != null) {
            userRepository.findById(schoolClass.getTeacherId()).ifPresent(owner -> result.add(
                    new ClassTeacherDto(owner.getId(), owner.getFullName(), owner.getEmail(), "FULL", true)));
        }
        result.addAll(jdbc.query("""
                select u.id, u.full_name, u.email, ct.permission from class_teachers ct join users u on u.id = ct.teacher_id
                 where ct.school_class_id = :c order by u.full_name
                """, new MapSqlParameterSource("c", classId), (rs, n) -> new ClassTeacherDto(rs.getLong("id"),
                rs.getString("full_name"), rs.getString("email"), rs.getString("permission"), false)));
        return result;
    }

    /**
     * Adds (or changes the right of) a co-teacher: an active teacher of the class's school. Anyone else - no account, a
     * student, a teacher of another school - is the same 404, so the form tells nothing about other schools.
     */
    @Transactional
    public ClassTeacherDto addClassTeacher(Long classId, String email, String permission) {
        SchoolClass schoolClass = requireClass(classId);
        Long classSchool = classSchool(classId);
        User teacher = userRepository.findByEmail(lower(email.trim()))
                .filter(u -> u.getRole() == Role.TEACHER && u.getStatus() == AccountStatus.ACTIVE)
                .filter(u -> classSchool == null || classSchool.equals(scope.schoolOf(u.getId())))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Nu există un profesor cu acest email în școala clasei."));
        if (Objects.equals(teacher.getId(), schoolClass.getTeacherId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Este deja profesorul clasei.");
        }
        jdbc.update("""
                insert into class_teachers (school_class_id, teacher_id, permission) values (:c, :t, :p)
                on conflict (school_class_id, teacher_id) do update set permission = excluded.permission
                """, new MapSqlParameterSource("c", classId).addValue("t", teacher.getId()).addValue("p", permission));
        auditLog.record(AuditEvent.of(AuditAction.CLASS_TEACHER_ADDED, classId, schoolClass.getName()).with(teacher)
                .details("FULL".equals(permission) ? "drepturi complete" : "doar corectare"));
        return new ClassTeacherDto(teacher.getId(), teacher.getFullName(), teacher.getEmail(), permission, false);
    }

    @Transactional
    public void removeClassTeacher(Long classId, Long teacherId) {
        SchoolClass schoolClass = requireClass(classId);
        int removed = jdbc.update("delete from class_teachers where school_class_id = :c and teacher_id = :t",
                new MapSqlParameterSource("c", classId).addValue("t", teacherId));
        if (removed == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Nu e coprofesor la această clasă.");
        }
        AuditEvent event = AuditEvent.of(AuditAction.CLASS_TEACHER_REMOVED, classId, schoolClass.getName());
        auditLog.record(userRepository.findById(teacherId).map(event::with).orElse(event));
    }

    // --- tests shared with the school ---

    @Transactional
    public void setSharing(Long quizId, boolean shared) {
        String title = jdbc.query("update quizzes set shared_with_school = :s where id = :id returning title",
                new MapSqlParameterSource("s", shared).addValue("id", quizId), (rs, n) -> rs.getString(1))
                .stream().findFirst().orElseThrow(() -> new ContentNotFoundException("Quiz", quizId));
        auditLog.record(AuditEvent.of(AuditAction.QUIZ_SHARED, quizId, title)
                .details(shared ? "partajat cu școala" : "nu mai e partajat"));
    }

    /** The tests the other teachers of the signed-in teacher's school shared (none without a school). */
    @Transactional(readOnly = true)
    public List<SchoolQuizDto> schoolQuizzes() {
        Long me = scope.currentUserId();
        Long school = me == null ? null : scope.schoolOf(me);
        if (school == null) {
            return List.of();
        }
        return jdbc.query("""
                select q.id, q.title, q.description, a.full_name,
                       (select count(*) from quiz_items i where i.quiz_id = q.id and i.deleted_at is null) as questions
                  from quizzes q join users a on a.id = q.teacher_id
                 where q.shared_with_school and not q.is_template and a.school_id = :school and q.teacher_id <> :me
                 order by q.title, q.id
                """, new MapSqlParameterSource("school", school).addValue("me", me),
                (rs, n) -> new SchoolQuizDto(rs.getLong("id"), rs.getString("title"), rs.getString("description"),
                        rs.getString("full_name"), rs.getLong("questions")));
    }

    /** Every test shared with a school (an ADMIN's list). */
    @Transactional(readOnly = true)
    public List<Long> allSharedQuizIds() {
        return jdbc.getJdbcTemplate().queryForList("select id from quizzes where shared_with_school", Long.class);
    }

    /** Is the test shared with the school? (for the author's menu) */
    @Transactional(readOnly = true)
    public List<Long> sharedQuizIds(java.util.Collection<Long> quizIds) {
        if (quizIds.isEmpty()) {
            return List.of();
        }
        return jdbc.queryForList("select id from quizzes where shared_with_school and id in (:ids)",
                new MapSqlParameterSource("ids", quizIds), Long.class);
    }

    // --- helpers ---

    private String requireSchool(Long schoolId) {
        return jdbc.query("select name from schools where id = :id", new MapSqlParameterSource("id", schoolId),
                (rs, n) -> rs.getString(1)).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Școala nu există."));
    }

    private SchoolClass requireClass(Long classId) {
        return classRepository.findById(classId).orElseThrow(() -> new ContentNotFoundException("SchoolClass", classId));
    }

    private Long classSchool(Long classId) {
        return jdbc.queryForObject("select school_id from school_classes where id = :c",
                new MapSqlParameterSource("c", classId), Long.class);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String lower(String value) {
        return value.toLowerCase(Locale.ROOT);
    }
}
