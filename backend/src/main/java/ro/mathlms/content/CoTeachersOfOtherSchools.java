package ro.mathlms.content;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.user.UserRepository;

import java.util.List;

/**
 * A class's co-teachers come from its school (7.5). That is checked when one is added; when a teacher or a class changes
 * school afterwards, the co-teachers left on the wrong side go here, or they would keep the students and the grades of a
 * school they are no longer in (audit 2026-12-28 M1). A class without a school keeps everybody, and one that joins a
 * school keeps the co-teachers who have none yet: an admin adds the teachers of a new school one by one.
 */
@Component
public class CoTeachersOfOtherSchools {

    private record Removed(long classId, String className, long teacherId) {
    }

    private final NamedParameterJdbcTemplate jdbc;
    private final UserRepository users;
    private final AuditLog auditLog;

    public CoTeachersOfOtherSchools(NamedParameterJdbcTemplate jdbc, UserRepository users, AuditLog auditLog) {
        this.jdbc = jdbc;
        this.users = users;
        this.auditLog = auditLog;
    }

    /** After the teacher changed school (or left it): on the classes they help with, and on the ones they own. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void removeAfterMoving(Long teacherId) {
        remove("(ct.teacher_id = :id or (c.teacher_id = :id and u.school_id is not null))", teacherId);
    }

    /** After the class changed school. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void removeFrom(Long classId) {
        remove("c.id = :id and u.school_id is not null", classId);
    }

    private void remove(String which, Long id) {
        List<Removed> removed = jdbc.query("""
                delete from class_teachers ct using school_classes c, users u
                 where c.id = ct.school_class_id and u.id = ct.teacher_id
                   and c.school_id is not null and u.school_id is distinct from c.school_id
                   and\s""" + which + " returning c.id, c.name, ct.teacher_id",
                new MapSqlParameterSource("id", id),
                (rs, n) -> new Removed(rs.getLong(1), rs.getString(2), rs.getLong(3)));
        removed.forEach(row -> {
            AuditEvent event = AuditEvent.of(AuditAction.CLASS_TEACHER_REMOVED, row.classId(), row.className())
                    .details("nu mai e în școala clasei");
            auditLog.record(users.findById(row.teacherId()).map(event::with).orElse(event));
        });
    }
}
