package ro.mathlms.notification;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface NotificationRepository extends JpaRepository<Notification, Long> {

    /** What the bell shows: the latest 30, newest first (id breaks ties inside one transaction). */
    List<Notification> findTop30ByUserIdOrderByCreatedAtDescIdDesc(Long userId);

    /** Every notification of the account, for the GDPR export. */
    List<Notification> findByUserIdOrderByCreatedAtDescIdDesc(Long userId);

    long countByUserIdAndReadAtIsNull(Long userId);

    boolean existsByUserIdAndTypeAndLinkAndReadAtIsNull(Long userId, NotificationType type, String link);

    /** The user's own notification - someone else's is "not found", the same as a missing one. */
    Optional<Notification> findByIdAndUserId(Long id, Long userId);

    /** The bell entries that point at something deleted (a conversation), so none opens a page that is gone. */
    @Modifying
    @Query("delete from Notification n where n.link = :link")
    int deleteByLink(@Param("link") String link);

    /** The same for several. */
    @Modifying
    @Query("delete from Notification n where n.link in :links")
    int deleteByLinkIn(@Param("links") Collection<String> links);

    @Modifying
    @Query("update Notification n set n.readAt = :now where n.userId = :userId and n.readAt is null")
    int markAllRead(@Param("userId") Long userId, @Param("now") Instant now);

    /** The cleanup: read notifications created before {@code readBefore}, unread ones before {@code unreadBefore}. */
    @Modifying
    @Query("""
            delete from Notification n
            where (n.readAt is not null and n.createdAt < :readBefore)
               or (n.readAt is null and n.createdAt < :unreadBefore)
            """)
    int deleteExpired(@Param("readBefore") Instant readBefore, @Param("unreadBefore") Instant unreadBefore);
}
