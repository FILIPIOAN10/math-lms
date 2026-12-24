package ro.mathlms.consent;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface StudentConsentRepository extends JpaRepository<StudentConsent, Long> {

    Optional<StudentConsent> findByLinkCode(String linkCode);

    /** Whose link this is, without loading the row: it is read once their account is locked. */
    @Query("select c.studentId from StudentConsent c where c.linkCode = :code")
    Optional<Long> findStudentIdByLinkCode(@Param("code") String code);

    /** The answers a parent gave from this account. */
    List<StudentConsent> findByRecordedByAndAnsweredBy(Long recordedBy, AnsweredBy answeredBy);

    /**
     * A parent's account is erased: their address goes. The answer stays, with the name it was given under: it is the
     * proof the child's account rests on, for as long as that account exists.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update StudentConsent c set c.parentEmail = null where lower(c.parentEmail) = lower(:email)")
    void forgetAddress(@Param("email") String email);
}
