package ro.mathlms.formulas;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.formulas.FormulaBlocks.Block;
import ro.mathlms.formulas.FormulaDtos.AddRequest;
import ro.mathlms.formulas.FormulaDtos.EntryDto;
import ro.mathlms.formulas.FormulaDtos.FormulaDto;
import ro.mathlms.formulas.FormulaDtos.SheetDto;
import ro.mathlms.review.LeitnerEngine;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Fișa mea de formule (6.5). The lesson's {@code :::formula} blocks become {@code en_formulas} when the lesson is
 * approved; a student saves them (or writes their own) on a sheet they order and annotate, and „Repetă” runs the same
 * Leitner rule as the review (boxes 1–5, 1/3/7/14/30 days). A teacher may recommend a sheet for a class.
 */
@Service
public class FormulaSheetService {

    public static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    public static final int MAX_ENTRIES = 200;
    public static final int MAX_LATEX = 1000;
    public static final int MAX_NOTE = 300;
    public static final int MAX_NAME = 120;

    private final NamedParameterJdbcTemplate jdbc;
    private final UserRepository userRepository;
    private final Clock clock;

    @Autowired
    public FormulaSheetService(NamedParameterJdbcTemplate jdbc, UserRepository userRepository, Clock clock) {
        this.jdbc = jdbc;
        this.userRepository = userRepository;
        this.clock = clock;
    }

    /** The same service on another clock (tests). */
    FormulaSheetService withClock(Clock other) {
        return new FormulaSheetService(jdbc, userRepository, other);
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(ZONE));
    }

    private Long studentId(String email) {
        return userRepository.findByEmail(email).map(User::getId)
                .orElseThrow(() -> new FormulaSheetException(org.springframework.http.HttpStatus.NOT_FOUND, "Contul nu există."));
    }

    // ---- the lesson ----

    /** Upserts the lesson's formula blocks by id; the ones gone from the lesson are retired, never deleted. */
    @Transactional
    public void syncLesson(Long chapterId, String markdown) {
        List<Block> blocks = FormulaBlocks.parse(markdown);
        List<String> slugs = new ArrayList<>();
        int position = 0;
        for (Block block : blocks) {
            if (slugs.contains(block.slug()) || block.latex().length() > MAX_LATEX) {
                continue;
            }
            slugs.add(block.slug());
            jdbc.update("""
                    INSERT INTO en_formulas (chapter_id, slug, name, latex, position, retired)
                    VALUES (:c, :s, :n, :l, :p, FALSE)
                    ON CONFLICT (chapter_id, slug) DO UPDATE
                    SET name = EXCLUDED.name, latex = EXCLUDED.latex, position = EXCLUDED.position, retired = FALSE""",
                    new MapSqlParameterSource("c", chapterId).addValue("s", block.slug()).addValue("n", block.name())
                            .addValue("l", block.latex()).addValue("p", position++));
        }
        MapSqlParameterSource params = new MapSqlParameterSource("c", chapterId).addValue("slugs", slugs);
        jdbc.update(slugs.isEmpty()
                ? "UPDATE en_formulas SET retired = TRUE WHERE chapter_id = :c"
                : "UPDATE en_formulas SET retired = TRUE WHERE chapter_id = :c AND slug NOT IN (:slugs)", params);
    }

    /**
     * Syncs every approved lesson again (at start, see {@link FormulaLessonSync}): the lessons approved before a rule
     * existed get their formulas without a new approval. Idempotent; a draft or flagged lesson is never read.
     */
    @Transactional
    public int syncApprovedLessons() {
        List<Map<String, Object>> lessons = jdbc.queryForList(
                "SELECT chapter_id, markdown FROM en_chapter_lessons WHERE status = 'approved'", Map.of());
        for (Map<String, Object> lesson : lessons) {
            syncLesson(((Number) lesson.get("chapter_id")).longValue(), (String) lesson.get("markdown"));
        }
        return lessons.size();
    }

    /** Every formula still in a lesson, in EN order (the teacher's picker). */
    @Transactional(readOnly = true)
    public List<FormulaDto> formulas() {
        return jdbc.query("""
                SELECT f.id, f.chapter_id, c.code, c.title, f.slug, f.name, f.latex
                FROM en_formulas f JOIN en_chapters c ON c.id = f.chapter_id
                WHERE NOT f.retired ORDER BY c.position, f.position""", Map.of(), (rs, i) -> formula(rs));
    }

    private static FormulaDto formula(ResultSet rs) throws SQLException {
        return new FormulaDto(rs.getLong("id"), rs.getLong("chapter_id"), rs.getString("code"), rs.getString("title"),
                rs.getString("slug"), rs.getString("name"), rs.getString("latex"));
    }

    // ---- the student's sheet ----

    private static final String ENTRY_SQL = """
            SELECT s.id, s.formula_id, f.slug, c.id AS chapter_id, c.code, c.title,
                   COALESCE(f.name, s.name) AS name, COALESCE(f.latex, s.latex) AS latex,
                   s.note, s.position, s.box, s.due_on
            FROM student_formula_sheet s
            LEFT JOIN en_formulas f ON f.id = s.formula_id
            LEFT JOIN en_chapters c ON c.id = COALESCE(f.chapter_id, s.chapter_id)
            """;

    private static EntryDto entry(ResultSet rs) throws SQLException {
        Date due = rs.getDate("due_on");
        long formulaId = rs.getLong("formula_id");
        boolean own = rs.wasNull();
        long chapterId = rs.getLong("chapter_id");
        Long chapter = rs.wasNull() ? null : chapterId;
        return new EntryDto(rs.getLong("id"), own ? null : formulaId, rs.getString("slug"), chapter, rs.getString("code"),
                rs.getString("title"), rs.getString("name"), rs.getString("latex"), rs.getString("note"),
                rs.getInt("position"), rs.getInt("box"), due == null ? null : due.toLocalDate(), own);
    }

    private List<EntryDto> entries(Long studentId) {
        return jdbc.query(ENTRY_SQL + " WHERE s.student_id = :s ORDER BY s.position, s.id", Map.of("s", studentId),
                (rs, i) -> entry(rs));
    }

    private EntryDto own(Long studentId, Long id) {
        return jdbc.query(ENTRY_SQL + " WHERE s.student_id = :s AND s.id = :id", Map.of("s", studentId, "id", id),
                (rs, i) -> entry(rs)).stream().findFirst().orElseThrow(FormulaSheetException::notFound);
    }

    @Transactional(readOnly = true)
    public SheetDto sheet(String email) {
        Long student = studentId(email);
        List<EntryDto> entries = entries(student);
        LocalDate today = today();
        int due = (int) entries.stream().filter(e -> e.dueOn() == null || !e.dueOn().isAfter(today)).count();
        return new SheetDto(entries, due, classFormulaIds(student).size());
    }

    @Transactional
    public EntryDto add(String email, AddRequest request) {
        Long student = studentId(email);
        Long formulaId = request.formulaId();
        if (formulaId == null && request.slug() != null && request.chapterId() != null) {
            formulaId = jdbc.query("SELECT id FROM en_formulas WHERE chapter_id = :c AND slug = :s",
                    Map.of("c", request.chapterId(), "s", request.slug()), (rs, i) -> rs.getLong(1))
                    .stream().findFirst().orElseThrow(() -> FormulaSheetException.invalid("Formula nu mai e în lecție."));
        }
        String note = trimmed(request.note(), MAX_NOTE, "Nota");
        if (formulaId != null) {
            Long existing = existingEntry(student, formulaId);
            if (existing != null) {
                return own(student, existing);
            }
            Long exists = jdbc.query("SELECT id FROM en_formulas WHERE id = :f", Map.of("f", formulaId), (rs, i) -> rs.getLong(1))
                    .stream().findFirst().orElse(null);
            if (exists == null) {
                throw FormulaSheetException.invalid("Formula nu există.");
            }
            requireRoom(student);
            Long id = insert(student, formulaId, null, null, null, note);
            return own(student, id);
        }
        String name = trimmed(request.name(), MAX_NAME, "Numele");
        String latex = trimmed(request.latex(), MAX_LATEX, "Formula");
        if (name == null || latex == null) {
            throw FormulaSheetException.invalid("Scrie numele și formula.");
        }
        requireRoom(student);
        Long chapterId = request.chapterId() == null ? null
                : jdbc.query("SELECT id FROM en_chapters WHERE id = :c", Map.of("c", request.chapterId()), (rs, i) -> rs.getLong(1))
                        .stream().findFirst().orElse(null);
        return own(student, insert(student, null, chapterId, name, latex, note));
    }

    private Long existingEntry(Long student, Long formulaId) {
        return jdbc.query("SELECT id FROM student_formula_sheet WHERE student_id = :s AND formula_id = :f",
                Map.of("s", student, "f", formulaId), (rs, i) -> rs.getLong(1)).stream().findFirst().orElse(null);
    }

    private void requireRoom(Long student) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM student_formula_sheet WHERE student_id = :s",
                Map.of("s", student), Integer.class);
        if (count != null && count >= MAX_ENTRIES) {
            throw FormulaSheetException.invalid("Fișa are deja " + MAX_ENTRIES + " de formule. Șterge câteva înainte.");
        }
    }

    private Long insert(Long student, Long formulaId, Long chapterId, String name, String latex, String note) {
        return jdbc.queryForObject("""
                INSERT INTO student_formula_sheet (student_id, formula_id, chapter_id, name, latex, note, position)
                VALUES (:s, :f, :c, :n, :l, :note,
                        (SELECT COALESCE(MAX(position) + 1, 0) FROM student_formula_sheet WHERE student_id = :s))
                RETURNING id""",
                new MapSqlParameterSource("s", student).addValue("f", formulaId).addValue("c", chapterId)
                        .addValue("n", name).addValue("l", latex).addValue("note", note), Long.class);
    }

    private static String trimmed(String value, int max, String what) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String text = value.strip();
        if (text.length() > max) {
            throw FormulaSheetException.invalid(what + " poate avea cel mult " + max + " de caractere.");
        }
        return text;
    }

    @Transactional
    public EntryDto updateNote(String email, Long id, String note) {
        Long student = studentId(email);
        own(student, id);
        jdbc.update("UPDATE student_formula_sheet SET note = :n WHERE id = :id",
                new MapSqlParameterSource("n", trimmed(note, MAX_NOTE, "Nota")).addValue("id", id));
        return own(student, id);
    }

    /** The new order: the ids given first, in that order; any left out keep theirs after them. */
    @Transactional
    public void order(String email, List<Long> ids) {
        Long student = studentId(email);
        List<Long> mine = entries(student).stream().map(EntryDto::id).toList();
        List<Long> ordered = new ArrayList<>(ids == null ? List.of() : ids.stream().filter(mine::contains).distinct().toList());
        mine.stream().filter(id -> !ordered.contains(id)).forEach(ordered::add);
        for (int i = 0; i < ordered.size(); i++) {
            jdbc.update("UPDATE student_formula_sheet SET position = :p WHERE id = :id",
                    Map.of("p", i, "id", ordered.get(i)));
        }
    }

    @Transactional
    public void remove(String email, Long id) {
        Long student = studentId(email);
        own(student, id);
        jdbc.update("DELETE FROM student_formula_sheet WHERE id = :id", Map.of("id", id));
    }

    // ---- „Repetă” ----

    @Transactional(readOnly = true)
    public List<EntryDto> drill(String email) {
        return jdbc.query(ENTRY_SQL + " WHERE s.student_id = :s AND (s.due_on IS NULL OR s.due_on <= :today)"
                        + " ORDER BY s.due_on NULLS FIRST, s.position",
                new MapSqlParameterSource("s", studentId(email)).addValue("today", today()), (rs, i) -> entry(rs));
    }

    /** „Știu” / „Nu știu”: the Leitner rule; a card never seen counts as due today in its box. */
    @Transactional
    public EntryDto answer(String email, Long id, boolean known) {
        Long student = studentId(email);
        EntryDto entry = own(student, id);
        LocalDate today = today();
        LeitnerEngine.Card current = new LeitnerEngine.Card(entry.box(), entry.dueOn() == null ? today : entry.dueOn());
        LeitnerEngine.Card next = LeitnerEngine.next(current, known, today);
        jdbc.update("UPDATE student_formula_sheet SET box = :b, due_on = :d WHERE id = :id",
                new MapSqlParameterSource("b", next.box()).addValue("d", next.dueOn()).addValue("id", id));
        return own(student, id);
    }

    // ---- the class's recommended sheet ----

    private List<Long> classFormulaIds(Long student) {
        return jdbc.query("""
                SELECT DISTINCT ON (cf.formula_id) cf.formula_id, cf.position
                FROM class_formula_sheets cf
                JOIN enrollments e ON e.school_class_id = cf.school_class_id
                JOIN school_classes c ON c.id = cf.school_class_id AND c.archived_at IS NULL
                JOIN en_formulas f ON f.id = cf.formula_id
                WHERE e.student_id = :s AND NOT f.retired
                ORDER BY cf.formula_id, cf.position""", Map.of("s", student), (rs, i) -> rs.getLong(1));
    }

    /** Copies the recommended formulas of the student's classes; the ones already saved are not added twice. */
    @Transactional
    public int copyClass(String email) {
        Long student = studentId(email);
        int added = 0;
        for (Long formulaId : classFormulaIds(student)) {
            if (existingEntry(student, formulaId) == null) {
                requireRoom(student);
                insert(student, formulaId, null, null, null, null);
                added++;
            }
        }
        return added;
    }

    @Transactional(readOnly = true)
    public List<FormulaDto> classSheet(Long classId) {
        return jdbc.query("""
                SELECT f.id, f.chapter_id, c.code, c.title, f.slug, f.name, f.latex
                FROM class_formula_sheets cf JOIN en_formulas f ON f.id = cf.formula_id
                JOIN en_chapters c ON c.id = f.chapter_id
                WHERE cf.school_class_id = :k ORDER BY cf.position""", Map.of("k", classId), (rs, i) -> formula(rs));
    }

    @Transactional
    public List<FormulaDto> saveClassSheet(Long classId, List<Long> formulaIds) {
        List<Long> ids = formulaIds == null ? List.of() : formulaIds.stream().distinct().toList();
        if (ids.size() > MAX_ENTRIES) {
            throw FormulaSheetException.invalid("Cel mult " + MAX_ENTRIES + " de formule.");
        }
        jdbc.update("DELETE FROM class_formula_sheets WHERE school_class_id = :k", Map.of("k", classId));
        for (int i = 0; i < ids.size(); i++) {
            jdbc.update("""
                    INSERT INTO class_formula_sheets (school_class_id, formula_id, position)
                    SELECT :k, id, :p FROM en_formulas WHERE id = :f""",
                    Map.of("k", classId, "p", i, "f", ids.get(i)));
        }
        return classSheet(classId);
    }

    /** GDPR erasure: the account stays as a tombstone, so the sheet goes explicitly. */
    @Transactional
    public void eraseStudent(Long studentId) {
        jdbc.update("DELETE FROM student_formula_sheet WHERE student_id = :s", Map.of("s", studentId));
    }

    /** The whole sheet as kept, for the GDPR export. */
    @Transactional(readOnly = true)
    public List<EntryDto> export(Long studentId) {
        return entries(studentId);
    }
}
