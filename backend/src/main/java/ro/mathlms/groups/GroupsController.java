package ro.mathlms.groups;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.groups.GroupMaker.Member;
import ro.mathlms.groups.GroupMaker.Mode;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.mastery.MasteryDtos.CellDto;
import ro.mathlms.mastery.MasteryDtos.StudentRowDto;
import ro.mathlms.mastery.MasteryService;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;
import java.util.Objects;
import java.util.OptionalDouble;
import java.util.Random;
import java.util.stream.Stream;

/** Work groups for a lesson, made on the spot from the class's levels; nothing is saved. */
@RestController
public class GroupsController {

    static final int MIN_SIZE = 2;
    static final int MAX_SIZE = 10;

    private final MasteryService mastery;
    private final EnMasteryService enMastery;
    private final TeacherScope scope;

    public GroupsController(MasteryService mastery, EnMasteryService enMastery, TeacherScope scope) {
        this.mastery = mastery;
        this.enMastery = enMastery;
        this.scope = scope;
    }

    /** Names only: the groups are read out or shown to the class, a student's level is not. */
    public record GroupMemberDto(Long studentId, String fullName) {
    }

    public record GroupDto(List<GroupMemberDto> members) {
    }

    /**
     * The class in groups of at most {@code size}, by the level at one of its chapters ({@code chapterId}), at an EN
     * chapter ({@code enChapterId}), or, with neither, by the mean over all of them.
     */
    @GetMapping("/api/admin/classes/{classId}/groups")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<GroupDto> groups(@PathVariable Long classId, @RequestParam(required = false) Long chapterId,
                                 @RequestParam(required = false) Long enChapterId,
                                 @RequestParam(defaultValue = "4") int size,
                                 @RequestParam(defaultValue = "MIXED") Mode mode,
                                 @RequestParam(defaultValue = "false") boolean shuffle) {
        scope.requireClass(classId);
        List<StudentRowDto> own = enChapterId == null ? mastery.forClass(classId).students() : List.of();
        List<StudentRowDto> en = chapterId == null ? enMastery.forClass(classId).students() : List.of();
        Long wanted = chapterId == null ? enChapterId : chapterId;
        List<Member> members = (own.isEmpty() ? en : own).stream()
                .map(s -> new Member(s.studentId(), s.fullName(), level(s.studentId(), own, en, wanted))).toList();
        return GroupMaker.make(members, Math.clamp(size, MIN_SIZE, MAX_SIZE), mode, shuffle ? new Random() : null).stream()
                .map(g -> new GroupDto(g.stream().map(m -> new GroupMemberDto(m.studentId(), m.fullName())).toList()))
                .toList();
    }

    /** The student's percent at the wanted chapter, or the mean of all those with answers; null = none. */
    private static Double level(Long studentId, List<StudentRowDto> own, List<StudentRowDto> en, Long wanted) {
        OptionalDouble mean = Stream.concat(own.stream(), en.stream())
                .filter(s -> s.studentId().equals(studentId))
                .flatMap(s -> s.cells().stream())
                .filter(c -> wanted == null || c.chapterId().equals(wanted))
                .map(CellDto::percent).filter(Objects::nonNull)
                .mapToInt(Integer::intValue).average();
        return mean.isPresent() ? mean.getAsDouble() : null;
    }
}
