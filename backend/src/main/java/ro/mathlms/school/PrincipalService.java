package ro.mathlms.school;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.school.SchoolDtos.PrincipalClassDetailDto;
import ro.mathlms.school.SchoolDtos.PrincipalClassDto;
import ro.mathlms.school.SchoolDtos.TestStatDto;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;

/**
 * 7.5: what a principal reads - their school's classes in numbers (students, teachers, average of graded tests, who was
 * active, simulations), never a student's name, never a change. Another school's class is a 404.
 *
 * <p>The average is the share of points won on graded test papers (practice and EN simulations aside) of the class's
 * students, over the last 120 days; "active" = started any paper in the last 7 days.
 *
 * <p>An average needs {@link #MIN_STUDENTS} students: of a single paper it is that student's grade, with or without a name.
 * A test with fewer has no average, and stays out of the class's too, which would otherwise give the hidden one away.
 */
@Service
@Transactional(readOnly = true)
public class PrincipalService {

    /** The page tells the principal this number too (frontend/src/lib/school.ts). */
    static final int MIN_STUDENTS = 5;

    private static final String CLASS_STATS = """
            select c.id, c.name,
                   (select count(*) from enrollments e where e.school_class_id = c.id) as students,
                   (select cast(round(100.0 * sum(t.awarded) / nullif(sum(t.points), 0), 1) as float8)
                      from (select sum(r.awarded_points) as awarded, sum(i.points) as points
                              from quiz_attempts a
                              join item_responses r on r.attempt_id = a.id
                              join quiz_items i on i.id = r.item_id
                             where a.student_id in (select e.student_id from enrollments e where e.school_class_id = c.id)
                               and a.status = 'GRADED' and a.mode = 'TEST' and not a.simulation
                               and a.submitted_at > now() - interval '120 days'
                             group by a.quiz_id
                            having count(distinct a.student_id) >= :min) t) as average,
                   exists (select 1 from quiz_attempts a
                     where a.student_id in (select e.student_id from enrollments e where e.school_class_id = c.id)
                       and a.status = 'GRADED' and a.mode = 'TEST' and not a.simulation
                       and a.submitted_at > now() - interval '120 days') as graded,
                   (select count(distinct a.student_id) from quiz_attempts a
                     where a.student_id in (select e.student_id from enrollments e where e.school_class_id = c.id)
                       and a.started_at > now() - interval '7 days') as active7,
                   (select count(*) from quiz_attempts a
                     where a.student_id in (select e.student_id from enrollments e where e.school_class_id = c.id)
                       and a.mode = 'TEST' and a.submitted_at > now() - interval '30 days') as papers30,
                   (select count(*) from quiz_attempts a
                     where a.student_id in (select e.student_id from enrollments e where e.school_class_id = c.id)
                       and a.simulation and a.submitted_at is not null) as simulations
              from school_classes c
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final UserRepository userRepository;

    public PrincipalService(NamedParameterJdbcTemplate jdbc, UserRepository userRepository) {
        this.jdbc = jdbc;
        this.userRepository = userRepository;
    }

    public List<PrincipalClassDto> classes(String email) {
        Long school = schoolOf(email);
        return jdbc.query(CLASS_STATS + " where c.school_id = :school and c.archived_at is null and not c.demo order by c.name",
                new MapSqlParameterSource("school", school).addValue("min", MIN_STUDENTS),
                (rs, n) -> classRow(rs, teachers(rs.getLong("id"))));
    }

    public PrincipalClassDetailDto classDetail(String email, Long classId) {
        Long school = schoolOf(email);
        PrincipalClassDto row = jdbc.query(CLASS_STATS + " where c.school_id = :school and c.archived_at is null and not c.demo"
                        + " and c.id = :id",
                        new MapSqlParameterSource("school", school).addValue("id", classId).addValue("min", MIN_STUDENTS),
                        (rs, n) -> classRow(rs, teachers(classId)))
                .stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Clasa nu există."));
        List<TestStatDto> tests = jdbc.query("""
                select q.id, q.title,
                       count(distinct a.id) filter (where a.status = 'GRADED') as papers,
                       count(distinct a.student_id) filter (where a.status = 'GRADED') as students,
                       cast(round(100.0 * sum(r.awarded_points) filter (where a.status = 'GRADED')
                             / nullif(sum(i.points) filter (where a.status = 'GRADED'), 0), 1) as float8) as average
                  from quizzes q
                  left join quiz_attempts a on a.quiz_id = q.id and a.mode = 'TEST'
                       and a.student_id in (select e.student_id from enrollments e where e.school_class_id = :id)
                  left join item_responses r on r.attempt_id = a.id
                  left join quiz_items i on i.id = r.item_id
                 where not q.is_template and not q.exit_ticket
                   and (q.school_class_id = :id
                        or q.id in (select s.quiz_id from assignments s where s.school_class_id = :id))
                 group by q.id, q.title
                 order by q.id desc
                """, new MapSqlParameterSource("id", classId),
                (rs, n) -> {
                    boolean tooFew = rs.getLong("students") < MIN_STUDENTS;
                    return new TestStatDto(rs.getLong("id"), rs.getString("title"), rs.getLong("papers"),
                            tooFew ? null : rs.getObject("average", Double.class), tooFew && rs.getLong("papers") > 0);
                });
        return new PrincipalClassDetailDto(row.id(), row.name(), row.students(), row.teachers(), row.average(),
                row.averageHidden(), row.activeLast7Days(), row.simulations(), tests);
    }

    private static PrincipalClassDto classRow(ResultSet rs, List<String> teachers) throws SQLException {
        Double average = rs.getObject("average", Double.class);
        return new PrincipalClassDto(rs.getLong("id"), rs.getString("name"), rs.getLong("students"), teachers, average,
                average == null && rs.getBoolean("graded"), rs.getLong("active7"), rs.getLong("papers30"),
                rs.getLong("simulations"));
    }

    private List<String> teachers(long classId) {
        return jdbc.queryForList("""
                select u.full_name from users u
                 where u.id = (select teacher_id from school_classes where id = :id)
                    or u.id in (select teacher_id from class_teachers where school_class_id = :id)
                 order by u.full_name
                """, new MapSqlParameterSource("id", classId), String.class);
    }

    /** The principal's school; a principal without one sees nothing (no school = no classes, not every class). */
    private Long schoolOf(String email) {
        User principal = userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        List<Long> school = jdbc.queryForList("select school_id from users where id = :id and school_id is not null",
                new MapSqlParameterSource("id", principal.getId()), Long.class);
        return school.isEmpty() ? -1L : school.getFirst();
    }
}
