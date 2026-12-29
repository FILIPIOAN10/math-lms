package ro.mathlms.school;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import ro.mathlms.user.Role;

import java.util.List;

/** 7.5: schools, co-teachers, sharing and the principal's numbers. */
public final class SchoolDtos {

    private SchoolDtos() {
    }

    public record SchoolDto(Long id, String name, String city, long teachers, long principals, long classes) {
    }

    public record CreateSchoolRequest(@NotBlank @Size(max = 200) String name, @Size(max = 100) String city) {
    }

    /** Puts an account in the school; {@code role} TEACHER or PRINCIPAL (the account must already be staff). */
    public record MemberRequest(@NotBlank @Email String email, @NotNull Role role) {
    }

    public record MemberDto(Long id, String name, String email, Role role) {
    }

    /** A class's teacher: its owner ({@code owner} true, always FULL) or a co-teacher. */
    public record ClassTeacherDto(Long teacherId, String name, String email, String permission, boolean owner) {
    }

    public record AddClassTeacherRequest(@NotBlank @Email String email,
                                         @NotNull @Pattern(regexp = "FULL|GRADE") String permission) {
    }

    public record SharingRequest(boolean shared) {
    }

    /** A test a colleague shared with the school: read and copied, never changed. */
    public record SchoolQuizDto(Long id, String title, String description, String author, long questions) {
    }

    /**
     * One class on the principal's board: numbers only, no student names. {@code averageHidden}: there are graded papers,
     * from too few students to show an average (PrincipalService).
     */
    public record PrincipalClassDto(Long id, String name, long students, List<String> teachers, Double average,
                                    boolean averageHidden, long activeLast7Days, long papersLast30Days, long simulations) {
    }

    public record TestStatDto(Long quizId, String title, long papers, Double average, boolean averageHidden) {
    }

    public record PrincipalClassDetailDto(Long id, String name, long students, List<String> teachers, Double average,
                                          boolean averageHidden, long activeLast7Days, long simulations, List<TestStatDto> tests) {
    }
}
