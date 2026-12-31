package ro.mathlms.content;

import java.time.Instant;

/**
 * A school class as the API returns it. {@code teacherId}: who owns the class (null = only ADMINs see it); the admin's
 * class page shows and changes it. {@code archivedAt}: when it went in the archive, null for a class of this year. {@code demo}: a
 * „Clasă de probă", with made-up students.
 */
public record SchoolClassDto(Long id, String name, String description, Long teacherId, Instant archivedAt,
                             boolean demo) {
    public static SchoolClassDto from(SchoolClass schoolClass) {
        return new SchoolClassDto(schoolClass.getId(), schoolClass.getName(),
                schoolClass.getDescription(), schoolClass.getTeacherId(), schoolClass.getArchivedAt(),
                schoolClass.isDemo());
    }
}
