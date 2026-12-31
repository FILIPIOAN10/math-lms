package ro.mathlms.user;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User,Long> {
    Optional<User> findByEmail(String email);

    /** Only the id, so that {@link #lockById} is what first reads the row. */
    @Query("select u.id from User u where u.email = :email")
    Optional<Long> findIdByEmail(@Param("email") String email);

    /**
     * The user's row, held until the transaction ends: one request at a time for things a double tap must not do twice
     * (a recap answer, starting a simulation).
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> lockById(@Param("id") Long id);

    Optional<User> findByCalendarTokenHash(String calendarTokenHash);

    /** Accounts with two-step sign-in on (their secrets are re-encrypted after a TOTP key change). */
    java.util.List<User> findByTotpSecretIsNotNull();

    boolean existsByEmail(String email);

    List<User> findByStatus(AccountStatus status);

    /** Everyone with this role (e.g. the ADMINs to notify), without loading every user. */
    List<User> findByRole(Role role);

    /** The students linked to one parent, by name. */
    List<User> findByParentIdOrderByFullName(Long parentId);

    /**
     * A student ONLY if linked to this parent — the authorization check of the parent API lives in
     * the query, so someone else's child and a non-existent id both come back empty.
     */
    Optional<User> findByIdAndParentId(Long id, Long parentId);

    /**
     * Non-erased accounts of a given status and role, with the parent eagerly fetched so the DTO
     * mapping can read it after the transaction closes (open-in-view is off). Ordered
     * by name for a stable admin list. Without the made-up students of a demo class.
     */
    @Query("select u from User u left join fetch u.parent"
            + " where u.status = :status and u.role = :role and u.erased = false and u.demo = false order by u.fullName")
    List<User> findByStatusAndRoleFetchParent(@Param("status") AccountStatus status,
                                              @Param("role") Role role);

    /** {@link #findByStatusAndRoleFetchParent} for these accounts only (a teacher's students), filtered in the query. */
    @Query("select u from User u left join fetch u.parent"
            + " where u.status = :status and u.role = :role and u.erased = false and u.demo = false and u.id in :ids order by u.fullName")
    List<User> findByStatusAndRoleAndIdInFetchParent(@Param("status") AccountStatus status, @Param("role") Role role,
                                                     @Param("ids") java.util.Collection<Long> ids);

    /** Găsește utilizatorii după rol și status care NU au contul șters (erased = false). */
    List<User> findByRoleAndStatusAndErasedFalse(Role role, AccountStatus status);

    /** The same without the made-up students of a demo class (V140): for what goes through every real student. */
    List<User> findByRoleAndStatusAndErasedFalseAndDemoFalse(Role role, AccountStatus status);

    /** The active students whose reminder time is between the two (both included) and who had none on {@code today}. */
    @Query(nativeQuery = true, value = """
            select id from users where role = 'STUDENT' and status = 'ACTIVE' and not erased
              and study_reminder_at between :from and :to
              and (study_reminder_sent_on is null or study_reminder_sent_on < :today)
            order by id""")
    List<Long> findStudyRemindersDue(@Param("from") LocalTime from, @Param("to") LocalTime to, @Param("today") LocalDate today);

    /** Takes a student's reminder of {@code today}: 1 = it is ours to send, 0 = already sent (perhaps by another server). */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(nativeQuery = true, value = """
            update users set study_reminder_sent_on = :today
            where id = :id and (study_reminder_sent_on is null or study_reminder_sent_on < :today)""")
    int claimStudyReminder(@Param("id") Long id, @Param("today") LocalDate today);

    /** The made-up students of one demo class, still enrolled in it or not: their address says which class it is. */
    @Query("select u.id from User u where u.demo = true and u.email like concat(:prefix, '%')")
    List<Long> findDemoIds(@Param("prefix") String emailPrefix);

    /**
     * Unlinks every student of this parent (GDPR erasure of the parent): the children must not stay tied to a tombstone,
     * which would also block linking them to a new parent. Returns how many were unlinked.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update User u set u.parent = null where u.parent.id = :parentId")
    int unlinkChildrenOf(@Param("parentId") Long parentId);
}
