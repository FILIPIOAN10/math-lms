package ro.mathlms.gradebook;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.gradebook.ClassGradebookService.Gradebook;
import ro.mathlms.gradebook.ClassGradebookService.Period;
import ro.mathlms.teaching.TeacherScope;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * The class gradebook: on the screen for a class in the archive, or as a file the teacher downloads ("Descarcă notele"):
 * CSV, Excel or PDF, optionally for a period ({@code from}/{@code to}, both days included, by the day the paper was
 * handed in). Every download is journalled.
 */
@RestController
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class ClassGradebookController {

    private static final MediaType CSV = new MediaType("text", "csv", StandardCharsets.UTF_8);
    private static final MediaType XLSX =
            MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private final ClassGradebookService service;
    private final TeacherScope scope;
    private final Clock clock;

    public ClassGradebookController(ClassGradebookService service, TeacherScope scope, Clock clock) {
        this.service = service;
        this.scope = scope;
        this.clock = clock;
    }

    /** The gradebook on the screen: every paper ever; {@code grades.get(i)} is at {@code tests.get(i)}, null = none. */
    public record GradebookDto(String className, List<TestDto> tests, List<StudentGradesDto> students) {

        public record TestDto(Long quizId, String title) {
        }

        /**
         * {@code average}: over the tests the student has a grade at, null = none. {@code corrected.get(i)}: the grade at
         * {@code tests.get(i)} with what the corrections earned, null = nothing earned; never part of the average.
         */
        public record StudentGradesDto(Long studentId, String fullName, List<BigDecimal> grades, BigDecimal average,
                                       List<BigDecimal> corrected) {
        }

        static GradebookDto from(Gradebook book) {
            return new GradebookDto(book.className(),
                    book.tests().stream().map(t -> new TestDto(t.quizId(), t.title())).toList(),
                    book.students().stream().map(s -> new StudentGradesDto(s.studentId(), s.fullName(), s.grades(),
                            ClassGradebookService.studentAverage(s), s.corrected())).toList());
        }
    }

    @GetMapping("/api/admin/classes/{classId}/grades")
    public GradebookDto grades(@PathVariable Long classId) {
        scope.requireClass(classId);
        return GradebookDto.from(service.forClass(classId));
    }

    @GetMapping("/api/admin/classes/{classId}/grades.csv")
    public ResponseEntity<byte[]> csv(@PathVariable Long classId,
                                      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        Period period = period(classId, from, to);
        Gradebook book = service.forClass(classId, period);
        service.recordExport(classId, book.className(), "csv", period);
        // Bytes, not a String: the charset is ours (UTF-8 after the BOM), not whatever a converter would pick.
        return file(CSV, book, "csv", ClassGradebookService.toCsv(book).getBytes(StandardCharsets.UTF_8));
    }

    @GetMapping("/api/admin/classes/{classId}/grades.xlsx")
    public ResponseEntity<byte[]> xlsx(@PathVariable Long classId,
                                       @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                       @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        Period period = period(classId, from, to);
        Gradebook book = service.forClass(classId, period);
        service.recordExport(classId, book.className(), "xlsx", period);
        return file(XLSX, book, "xlsx", GradebookXlsxWriter.write(book, label(period)));
    }

    @GetMapping("/api/admin/classes/{classId}/grades.pdf")
    public ResponseEntity<byte[]> pdf(@PathVariable Long classId,
                                      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        Period period = period(classId, from, to);
        Gradebook book = service.forClass(classId, period);
        service.recordExport(classId, book.className(), "pdf", period);
        LocalDateTime madeAt = LocalDateTime.ofInstant(clock.instant(), ClassGradebookService.SCHOOL_ZONE);
        return file(MediaType.APPLICATION_PDF, book, "pdf", GradebookPdfWriter.write(book, label(period), madeAt));
    }

    /** The class checked first (another teacher's class is a 404 whatever the dates), then the days. */
    private Period period(Long classId, LocalDate from, LocalDate to) {
        scope.requireClass(classId);
        try {
            return Period.of(from, to);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }

    private static String label(Period period) {
        return period == null ? ClassGradebookService.ALL_TIME : period.label();
    }

    private static ResponseEntity<byte[]> file(MediaType type, Gradebook book, String extension, byte[] body) {
        return ResponseEntity.ok()
                .contentType(type)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename("note-" + book.className() + "." + extension, StandardCharsets.UTF_8).build().toString())
                .cacheControl(CacheControl.noStore()) // names and grades: never in a shared or disk cache
                .body(body);
    }
}
