package ro.mathlms.school;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 7.5, the admin's side of a school beyond {@link SchoolAccessIntegrationTest}: the counts on the list of schools, the
 * requests that are refused (no name, no such account or school, a role a school does not hold, an account not yet
 * active), taking a member out of a school, and a principal who belongs to no school.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class SchoolMembershipIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;

    private String stamp;
    private long school;
    private long otherSchool;
    private User teacher;
    private User principal;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        school = school("Școala M " + stamp);
        otherSchool = school("Școala N " + stamp);
        teacher = active("prof", Role.TEACHER, school);
        principal = active("director", Role.PRINCIPAL, school);
        SchoolClass owned = new SchoolClass("7A " + stamp, null);
        owned.assignTeacher(teacher.getId());
        owned = classRepository.saveAndFlush(owned);
        jdbc.update("update school_classes set school_id = ? where id = ?", school, owned.getId());
    }

    @Test
    void theListOfSchoolsCountsTeachersPrincipalsAndClasses() throws Exception {
        mockMvc.perform(get("/api/admin/schools").with(admin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + school + ")].teachers", hasItem(1)))
                .andExpect(jsonPath("$[?(@.id == " + school + ")].principals", hasItem(1)))
                .andExpect(jsonPath("$[?(@.id == " + school + ")].classes", hasItem(1)))
                .andExpect(jsonPath("$[?(@.id == " + otherSchool + ")].classes", hasItem(0)));
    }

    @Test
    void aSchoolNeedsAName() throws Exception {
        mockMvc.perform(post("/api/admin/schools").with(admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"  \",\"city\":\"Iași\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/admin/schools").with(admin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"" + "x".repeat(201) + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void aMemberRequestIsRefusedForAMissingAccountOrSchoolAWrongRoleOrAnAccountNotYetActive() throws Exception {
        setMember(school, "nimeni." + stamp + "@scoala.ro", "TEACHER").andExpect(status().isNotFound());
        setMember(Long.MAX_VALUE, teacher.getEmail(), "TEACHER").andExpect(status().isNotFound());
        setMember(otherSchool, teacher.getEmail(), "STUDENT").andExpect(status().isBadRequest());
        setMember(otherSchool, teacher.getEmail(), "ADMIN").andExpect(status().isBadRequest());
        setMember(otherSchool, "nu-e-email", "TEACHER").andExpect(status().isBadRequest());

        User waiting = User.registerLocal("asteapta." + stamp + "@scoala.ro", "Nume asteapta", "HASH", Role.TEACHER);
        userRepository.save(waiting); // the email not even confirmed
        setMember(otherSchool, waiting.getEmail(), "TEACHER").andExpect(status().isBadRequest());

        // nothing moved
        assertThat(schoolOf(teacher)).isEqualTo(school);
        assertThat(jdbc.queryForObject("select school_id from users where id = ?", Long.class, waiting.getId())).isNull();
    }

    @Test
    void aMemberTakenOutOfTheSchoolIsNoLongerListedAndASecondTryIsNotFound() throws Exception {
        mockMvc.perform(delete("/api/admin/schools/" + school + "/members/" + teacher.getId()).with(admin()).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(schoolOf(teacher)).isNull();
        mockMvc.perform(get("/api/admin/schools/" + school + "/members").with(admin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].email", not(hasItem(teacher.getEmail()))))
                .andExpect(jsonPath("$[*].email", hasItem(principal.getEmail())));

        mockMvc.perform(delete("/api/admin/schools/" + school + "/members/" + teacher.getId()).with(admin()).with(csrf()))
                .andExpect(status().isNotFound());
        // a member of another school is not this school's to remove
        mockMvc.perform(delete("/api/admin/schools/" + otherSchool + "/members/" + principal.getId()).with(admin())
                        .with(csrf()))
                .andExpect(status().isNotFound());
        assertThat(schoolOf(principal)).isEqualTo(school);
    }

    @Test
    void onlyTheAdminTakesAMemberOut() throws Exception {
        mockMvc.perform(delete("/api/admin/schools/" + school + "/members/" + teacher.getId())
                        .with(as(principal, "PRINCIPAL")).with(csrf()))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/schools/" + school + "/members").with(as(teacher, "TEACHER")))
                .andExpect(status().isForbidden());
        assertThat(schoolOf(teacher)).isEqualTo(school);
    }

    @Test
    void aPrincipalWithoutASchoolSeesNoClassAtAll() throws Exception {
        User alone = active("singur", Role.PRINCIPAL, school);
        jdbc.update("update users set school_id = null where id = ?", alone.getId());
        mockMvc.perform(get("/api/principal/classes").with(as(alone, "PRINCIPAL")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());
        long anyClass = jdbc.queryForObject("select id from school_classes where school_id = ? limit 1", Long.class, school);
        mockMvc.perform(get("/api/principal/classes/" + anyClass).with(as(alone, "PRINCIPAL")))
                .andExpect(status().isNotFound());
    }

    // --- helpers ---

    private org.springframework.test.web.servlet.ResultActions setMember(long schoolId, String email, String role)
            throws Exception {
        return mockMvc.perform(put("/api/admin/schools/" + schoolId + "/members").with(admin()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"role\":\"" + role + "\"}"));
    }

    private Long schoolOf(User account) {
        return jdbc.queryForObject("select school_id from users where id = ?", Long.class, account.getId());
    }

    private long school(String name) {
        return jdbc.queryForObject("insert into schools (name) values (?) returning id", Long.class, name);
    }

    private User active(String who, Role role, long schoolId) {
        User user = User.registerLocal(who + "." + stamp + "@scoala.ro", "Nume " + who, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        User saved = userRepository.save(user);
        jdbc.update("update users set school_id = ? where id = ?", schoolId, saved.getId());
        return saved;
    }

    private static RequestPostProcessor as(User account, String role) {
        return user(account.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + role),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private RequestPostProcessor admin() {
        return user("platforma." + stamp + "@scoala.ro").authorities(new SimpleGrantedAuthority("ROLE_ADMIN"),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }
}
