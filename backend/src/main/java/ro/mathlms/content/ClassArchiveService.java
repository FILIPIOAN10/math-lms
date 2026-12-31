package ro.mathlms.content;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.stream.IntStream;

/**
 * The end of a school year. A class in the archive leaves the daily lists: its students and their parents no longer see
 * it (their own results stay theirs) and nothing new is given to it, but its teachers still read its grades and can take
 * it out again. {@link #startSchoolYear} does it for several classes at once and opens next year's class for the same
 * students.
 */
@Service
public class ClassArchiveService {

    private static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    /** The last put away first; the ones put away together by name („9A” before „10A”). */
    private static final Comparator<SchoolClass> NEWEST_FIRST = Comparator.comparing(SchoolClass::getArchivedAt).reversed()
            .thenComparing(SchoolClass::getName, NaturalOrder.BY_NAME);

    /** What the new school year brings to one class: {@code nextName} null = it only goes in the archive. */
    public record ClassMove(Long classId, String nextName) {
    }

    private final SchoolClassRepository repository;
    private final AuditLog auditLog;
    private final Clock clock;

    public ClassArchiveService(SchoolClassRepository repository, AuditLog auditLog, Clock clock) {
        this.repository = repository;
        this.auditLog = auditLog;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<SchoolClass> archived() {
        return repository.findByArchivedAtIsNotNull().stream().sorted(NEWEST_FIRST).toList();
    }

    @Transactional
    public SchoolClass archive(Long id) {
        return putAway(id, clock.instant());
    }

    /**
     * Takes the class out of the archive, with everything it had: its students see it again. It gets its name back unless
     * another class has it by now; then it keeps the one it has in the archive.
     */
    @Transactional
    public SchoolClass restore(Long id) {
        SchoolClass schoolClass = require(id);
        if (!schoolClass.isArchived()) {
            throw new ClassArchiveException("Clasa „" + schoolClass.getName() + "” nu e în arhivă.");
        }
        String before = schoolClass.getNameBeforeArchive();
        schoolClass.restore(repository.existsByName(before) ? schoolClass.getName() : before);
        SchoolClass saved = repository.save(schoolClass);
        auditLog.record(AuditEvent.of(AuditAction.CLASS_RESTORED, id, saved.getName()));
        return saved;
    }

    /**
     * Every class named here goes in the archive; the ones with a next name also get a new class with the same students,
     * teachers and settings - and an empty gradebook, no books and no homework. All or nothing. Answers the new classes.
     */
    @Transactional
    public List<SchoolClass> startSchoolYear(List<ClassMove> moves) {
        Instant now = clock.instant();
        // Every old class first: 5A can only become „6A” once last year's 6A has given the name up.
        List<String> oldNames = moves.stream().map(move -> require(move.classId()).getName()).toList();
        List<SchoolClass> old = moves.stream().map(move -> putAway(move.classId(), now)).toList();
        List<SchoolClass> opened = new ArrayList<>();
        for (int i = 0; i < moves.size(); i++) {
            if (moves.get(i).nextName() != null) {
                opened.add(openNext(old.get(i), oldNames.get(i), moves.get(i).nextName().strip()));
            }
        }
        return opened;
    }

    private SchoolClass putAway(Long id, Instant now) {
        SchoolClass schoolClass = require(id);
        String name = schoolClass.getName();
        if (schoolClass.isArchived()) {
            throw new ClassArchiveException("Clasa „" + name + "” e deja în arhivă.");
        }
        if (schoolClass.isDemo()) {
            throw new ClassArchiveException("O clasă de probă nu se arhivează: șterge-o de pe pagina ei.");
        }
        schoolClass.archive(freeArchiveName(name, LocalDate.ofInstant(now, ZONE)), now);
        SchoolClass saved = repository.saveAndFlush(schoolClass); // the name is free from here on
        auditLog.record(AuditEvent.of(AuditAction.CLASS_ARCHIVED, id, name)
                .details("în arhivă se numește „" + saved.getName() + "”"));
        return saved;
    }

    /** „8A (2025–2026)”, or „8A (2025–2026) 2” when a class of that name went in the archive the same year. */
    private String freeArchiveName(String name, LocalDate day) {
        return IntStream.iterate(1, copy -> copy + 1)
                .mapToObj(copy -> SchoolYear.archiveName(name, day, copy))
                .filter(candidate -> candidate.equals(name) || !repository.existsByName(candidate))
                .findFirst().orElseThrow();
    }

    private SchoolClass openNext(SchoolClass old, String oldName, String name) {
        if (repository.existsByName(name)) {
            throw new DuplicateContentException("Există deja o clasă cu numele „" + name + "”.");
        }
        SchoolClass next = new SchoolClass(name, old.getDescription());
        next.assignTeacher(old.getTeacherId());
        SchoolClass saved = repository.saveAndFlush(next);
        repository.copySettings(old.getId(), saved.getId());
        repository.copyCoTeachers(old.getId(), saved.getId());
        int students = repository.copyStudents(old.getId(), saved.getId());
        auditLog.record(AuditEvent.of(AuditAction.CLASS_CREATED, saved.getId(), name)
                .details("an școlar nou: " + RoCount.of(students, "elev", "elevi") + " din „" + oldName + "”"));
        return saved;
    }

    private SchoolClass require(Long id) {
        return repository.findById(id).orElseThrow(() -> new ContentNotFoundException("SchoolClass", id));
    }
}
