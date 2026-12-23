package ro.mathlms.messaging;

import ro.mathlms.storage.StorageProperties;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.notification.Notification;
import ro.mathlms.notification.NotificationRepository;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.storage.FileService;
import ro.mathlms.storage.ImageUploadSanitizer;
import ro.mathlms.common.AfterTransaction;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

import static ro.mathlms.messaging.MessagingDtos.*;

@Service
public class MessagingService {
    private static final Logger log = LoggerFactory.getLogger(MessagingService.class);
    private static final int PAGE_SIZE = 30;
    private static final Duration DELETE_WINDOW = Duration.ofMinutes(5);

    private final ConversationRepository conversations;
    private final MessageRepository messages;
    private final ConversationReadRepository reads;
    private final NotificationRepository notificationRepository;
    private final NotificationService notificationService;
    private final UserRepository users;
    private final EnrollmentRepository enrollments;
    private final SchoolClassRepository schoolClasses;
    private final QuizItemRepository quizItems;
    private final MessagingAccess access;
    private final FileService files;
    /** Where message pictures live: inside the uploads volume (app.storage.message-images-dir). */
    private final String imageDir;
    private final Clock clock;

    public MessagingService(ConversationRepository conversations, MessageRepository messages,
                            ConversationReadRepository reads, NotificationRepository notificationRepository,
                            NotificationService notificationService, UserRepository users,
                            EnrollmentRepository enrollments, SchoolClassRepository schoolClasses,
                            QuizItemRepository quizItems, MessagingAccess access, FileService files, Clock clock,
                            StorageProperties storage) {
        this.imageDir = storage.messageImagesDir();
        this.conversations = conversations;
        this.messages = messages;
        this.reads = reads;
        this.notificationRepository = notificationRepository;
        this.notificationService = notificationService;
        this.users = users;
        this.enrollments = enrollments;
        this.schoolClasses = schoolClasses;
        this.quizItems = quizItems;
        this.access = access;
        this.files = files;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<ContactDto> contacts(String email) {
        User actor = requireUser(email);
        Map<String, ContactDto> result = new LinkedHashMap<>();
        if (actor.getRole() == Role.STUDENT) {
            for (Enrollment enrollment : enrollments.findByStudentIdFetchClass(actor.getId())) {
                addTeacher(result, enrollment.getSchoolClass().getTeacherId(), null, false);
                for (Long coTeacher : schoolClasses.findCoTeacherIds(enrollment.getSchoolClass().getId())) {
                    addTeacher(result, coTeacher, null, false);
                }
            }
        } else if (actor.getRole() == Role.PARENT) {
            for (User child : users.findByParentIdOrderByFullName(actor.getId())) {
                for (Enrollment enrollment : enrollments.findByStudentIdFetchClass(child.getId())) {
                    addTeacher(result, enrollment.getSchoolClass().getTeacherId(), child.getId(), true);
                    for (Long coTeacher : schoolClasses.findCoTeacherIds(enrollment.getSchoolClass().getId())) {
                        addTeacher(result, coTeacher, child.getId(), true);
                    }
                }
            }
        } else if (isTeacher(actor.getRole())) {
            // Parents only while this teacher takes messages from them: a conversation with one is refused otherwise
            boolean parents = actor.isMessagesFromParents();
            for (SchoolClass schoolClass : schoolClasses.findCurrentTaughtBy(actor.getId())) {
                for (Enrollment enrollment : enrollments.findBySchoolClassIdFetchStudent(schoolClass.getId())) {
                    User student = enrollment.getStudent();
                    addContact(result, student, student.getId(), null);
                    User parent = student.getParent();
                    if (parents && parent != null) addContact(result, parent, student.getId(), null);
                }
            }
        }
        return result.values().stream().sorted(Comparator.comparing(ContactDto::fullName, String.CASE_INSENSITIVE_ORDER)).toList();
    }

    /** A teacher of the actor's (or their child's) class; for a parent, only while the teacher takes messages from parents. */
    private void addTeacher(Map<String, ContactDto> result, Long teacherId, Long studentId, boolean forParent) {
        if (teacherId == null) return;
        User teacher = users.findById(teacherId).orElse(null);
        if (teacher != null && !teacher.isErased() && isTeacher(teacher.getRole())
                && (!forParent || teacher.isMessagesFromParents())) {
            addContact(result, teacher, studentId, teacher.getOfficeHoursNote());
        }
    }

    private static void addContact(Map<String, ContactDto> result, User user, Long studentId, String note) {
        result.putIfAbsent(user.getRole() + ":" + user.getId() + ":" + studentId,
                new ContactDto(user.getId(), user.getFullName(), user.getRole().name(), studentId, note));
    }

    @Transactional
    public ConversationDto start(String email, ConversationStartRequest request) {
        User actor = requireUser(email);
        MessagingAccess.Target target = access.target(actor, request);
        Optional<Conversation> found = target.attemptId() == null
                ? conversations.findByTeacherIdAndOtherIdAndStudentIdAndAttemptIdIsNull(
                        target.teacherId(), target.otherId(), target.studentId())
                : conversations.findByOtherIdAndAttemptIdAndItemId(target.otherId(), target.attemptId(), target.itemId());
        Conversation conversation = found.orElseGet(() -> conversations.save(new Conversation(target.teacherId(),
                target.otherId(), target.studentId(), target.attemptId(), target.itemId(), target.subject(), clock.instant())));
        access.requireCanRead(actor, conversation);
        return summary(actor, conversation);
    }

    @Transactional(readOnly = true)
    public ConversationDto conversation(String email, Long conversationId) {
        User actor = requireUser(email);
        Conversation conversation = requireConversation(conversationId);
        access.requireCanRead(actor, conversation);
        return summary(actor, conversation);
    }

    @Transactional(readOnly = true)
    public List<ConversationDto> list(String email, String filter, int page) {
        User actor = requireUser(email);
        if (page < 0 || page > 1000) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pagina nu există.");
        String normalized = filter == null || filter.isBlank() ? "all" : filter;
        if (!List.of("all", "unread", "students", "parents", "attempts").contains(normalized)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Filtrul nu există.");
        }
        List<Conversation> selected = new ArrayList<>();
        long remainingSkip = (long) page * PAGE_SIZE;
        int batch = 0;
        while (selected.size() < PAGE_SIZE) {
            List<Conversation> candidates = conversations.findInboxCandidates(actor.getId(), isTeacher(actor.getRole()),
                    normalized, Instant.EPOCH, PageRequest.of(batch++, PAGE_SIZE));
            for (Conversation c : readable(actor, candidates)) {
                if (remainingSkip > 0) remainingSkip--;
                else if (selected.size() < PAGE_SIZE) selected.add(c);
            }
            if (candidates.size() < PAGE_SIZE) break;
        }
        return summaries(actor, selected);
    }

    /** Those the actor may still read, in the same order: a student who left the class takes theirs out of the list. */
    private List<Conversation> readable(User actor, List<Conversation> candidates) {
        access.preload(candidates);
        return candidates.stream().filter(c -> {
            try { access.requireCanRead(actor, c); return true; } catch (ResponseStatusException e) { return false; }
        }).toList();
    }

    @Transactional(readOnly = true)
    public List<MessageDto> thread(String email, Long conversationId, Long beforeId) {
        User actor = requireUser(email);
        Conversation conversation = requireConversation(conversationId);
        access.requireCanRead(actor, conversation);
        List<Message> rows = beforeId == null
                ? messages.findTop30ByConversationIdOrderByCreatedAtDescIdDesc(conversationId)
                : messages.findTop30ByConversationIdAndIdLessThanOrderByCreatedAtDescIdDesc(conversationId, beforeId);
        java.util.Collections.reverse(rows);
        Long readerId = actor.getId().equals(conversation.getTeacherId()) ? conversation.getOtherId() : conversation.getTeacherId();
        Instant otherReadAt = reads.findByConversationIdAndUserId(conversationId, readerId)
                .map(ConversationRead::getLastReadAt).orElse(Instant.EPOCH);
        Map<Long, String> senderNames = new LinkedHashMap<>();
        return rows.stream().map(m -> {
            String sender = senderNames.computeIfAbsent(m.getSenderId(), id -> users.findById(id).map(User::getFullName).orElse("—"));
            List<String> imageUrls = m.getDeletedAt() == null ? java.util.Arrays.stream(m.getImages())
                    .map(name -> "/api/messages/images/" + conversationId + "/" + name).toList() : List.of();
            return new MessageDto(m.getId(), m.getSenderId(), sender,
                    m.getDeletedAt() == null ? m.getBody() : "Mesaj șters", imageUrls, m.getCreatedAt(), m.getDeletedAt(),
                    !m.getCreatedAt().isAfter(otherReadAt), m.getSenderId().equals(actor.getId()));
        }).toList();
    }

    @Transactional
    public void markRead(String email, Long conversationId) {
        User actor = requireUser(email);
        Conversation conversation = requireConversation(conversationId);
        access.requireCanRead(actor, conversation);
        ConversationRead read = reads.findByConversationIdAndUserId(conversationId, actor.getId())
                .orElseGet(() -> new ConversationRead(conversationId, actor.getId(), clock.instant()));
        read.markRead(clock.instant());
        reads.save(read);
    }

    @Transactional
    public MessageDto send(String email, Long conversationId, String body, List<MultipartFile> imagesIn) {
        User actor = requireUser(email);
        Conversation conversation = requireConversation(conversationId);
        access.requireCanSend(actor, conversation);
        List<MultipartFile> uploads = imagesIn == null ? List.of() : imagesIn.stream().filter(f -> f != null && !f.isEmpty()).toList();
        if (uploads.size() > 3) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Poți atașa cel mult 3 imagini.");
        if (body == null || body.isBlank() || body.length() > Message.BODY_MAX) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mesajul trebuie să aibă între 1 și 4000 de caractere.");
        }
        Instant now = clock.instant();
        Message message = messages.save(new Message(conversationId, actor.getId(), body, now));
        List<String> stored = new ArrayList<>();
        try {
            for (MultipartFile upload : uploads) {
                MultipartFile clean = ImageUploadSanitizer.sanitize(upload, ImageUploadSanitizer.STUDENT_PHOTO_MAX_BYTES);
                stored.add(files.uploadImage(imageDir, clean));
            }
            message.setImages(stored.toArray(String[]::new));
        } catch (RuntimeException | IOException e) {
            for (String name : stored) {
                try { files.deleteImage(imageDir, name); } catch (IOException cleanup) { e.addSuppressed(cleanup); }
            }
            if (e instanceof RuntimeException runtime) throw runtime;
            // A 500 from ResponseStatusException is not logged by Spring: say here why the picture could not be stored.
            log.error("Could not store a message picture in {}", imageDir, e);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Imaginea nu a putut fi salvată.", e);
        }
        conversation.messageAdded(now);
        Long recipientId = actor.getId().equals(conversation.getTeacherId()) ? conversation.getOtherId() : conversation.getTeacherId();
        String link = "/mesaje/" + conversationId;
        if (!notificationRepository.existsByUserIdAndTypeAndLinkAndReadAtIsNull(recipientId, NotificationType.MESSAGE_RECEIVED, link)) {
            notificationService.notify(users.findById(recipientId).orElse(null), NotificationType.MESSAGE_RECEIVED,
                    "Mesaj nou de la " + actor.getFullName(), preview(body), link);
        }
        reads.findByConversationIdAndUserId(conversationId, actor.getId()).ifPresent(read -> read.markRead(now));
        return new MessageDto(message.getId(), actor.getId(), actor.getFullName(), message.getBody(),
                java.util.Arrays.stream(message.getImages()).map(name -> "/api/messages/images/" + conversationId + "/" + name).toList(),
                message.getCreatedAt(), null, false, true);
    }

    @Transactional
    public void deleteMessage(String email, Long messageId) {
        User actor = requireUser(email);
        Message message = messages.findById(messageId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        Conversation conversation = requireConversation(message.getConversationId());
        access.requireCanRead(actor, conversation);
        if (!message.getSenderId().equals(actor.getId()) || message.getDeletedAt() != null
                || clock.instant().isAfter(message.getCreatedAt().plus(DELETE_WINDOW))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Mesajul nu mai poate fi șters.");
        }
        List<String> imageNames = java.util.Arrays.asList(message.getImages());
        message.delete(clock.instant());
        if (!imageNames.isEmpty()) AfterTransaction.afterCommit(() -> imageNames.forEach(name -> {
            try {
                files.deleteImage(imageDir, name);
            } catch (IOException e) {
                log.warn("Deleted message photo {} could not be removed: {}", name, e.toString());
            }
        }));
    }

    /**
     * The teacher of a conversation deletes it whole, for both sides: its messages, read marks and pictures, and the
     * bell entries that point at it. Anyone else - the student or parent in it included - gets the usual 404.
     */
    @Transactional
    public void deleteConversation(String email, Long conversationId) {
        User actor = requireUser(email);
        Conversation conversation = requireConversation(conversationId);
        access.requireCanRead(actor, conversation);
        if (!actor.getId().equals(conversation.getTeacherId())) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        List<String> imageNames = messages.findAllByConversationIdInOrderByCreatedAtAscIdAsc(List.of(conversationId)).stream()
                .flatMap(m -> java.util.Arrays.stream(m.getImages())).toList();
        notificationRepository.deleteByLink("/mesaje/" + conversationId);
        conversations.delete(conversation); // messages and read marks go with it (ON DELETE CASCADE)
        if (!imageNames.isEmpty()) AfterTransaction.afterCommit(() -> imageNames.forEach(name -> {
            try {
                files.deleteImage(imageDir, name);
            } catch (IOException e) {
                log.warn("Photo {} of a deleted conversation could not be removed: {}", name, e.toString());
            }
        }));
    }

    @Transactional
    public void resolve(String email, Long conversationId) {
        User actor = requireUser(email);
        Conversation conversation = requireConversation(conversationId);
        access.requireCanRead(actor, conversation);
        if (!actor.getId().equals(conversation.getTeacherId())) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        conversation.resolve(clock.instant());
    }

    /** The menu's number, asked for again and again by every open page: only conversations with something unread are read. */
    @Transactional(readOnly = true)
    public long unreadCount(String email) {
        User actor = requireUser(email);
        List<Conversation> unread = conversations.findInboxCandidates(actor.getId(), isTeacher(actor.getRole()),
                "unread", Instant.EPOCH, Pageable.unpaged());
        return unreadTotals(actor, readable(actor, unread)).values().stream().mapToLong(Long::longValue).sum();
    }

    @Transactional(readOnly = true)
    public org.springframework.core.io.Resource image(String email, Long conversationId, String name) throws IOException {
        User actor = requireUser(email);
        Conversation conversation = requireConversation(conversationId);
        access.requireCanRead(actor, conversation);
        boolean used = messages.imageBelongsToConversation(conversationId, name);
        if (!used || name.contains("/") || name.contains("\\")) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return files.loadImage(imageDir, name);
    }

    private ConversationDto summary(User actor, Conversation conversation) {
        return summaries(actor, List.of(conversation)).getFirst();
    }

    private List<ConversationDto> summaries(User actor, List<Conversation> shown) {
        if (shown.isEmpty()) return List.of();
        Map<Long, Long> unread = unreadTotals(actor, shown);
        Map<Long, Message> latest = messages.findLatestOfEach(shown.stream().map(Conversation::getId).toList()).stream()
                .collect(Collectors.toMap(Message::getConversationId, Function.identity()));
        return shown.stream().map(c -> summary(actor, c, unread.getOrDefault(c.getId(), 0L), latest.get(c.getId()))).toList();
    }

    /** Conversation id -> the messages the actor has not read in it; one with none is missing. */
    private Map<Long, Long> unreadTotals(User actor, List<Conversation> of) {
        if (of.isEmpty()) return Map.of();
        return messages.countUnread(of.stream().map(Conversation::getId).toList(), actor.getId(), Instant.EPOCH).stream()
                .collect(Collectors.toMap(MessageRepository.UnreadTotal::getConversationId, MessageRepository.UnreadTotal::getTotal));
    }

    private ConversationDto summary(User actor, Conversation conversation, long unread, Message latest) {
        Long contactId = actor.getId().equals(conversation.getTeacherId()) ? conversation.getOtherId() : conversation.getTeacherId();
        User contact = users.findById(contactId).orElse(null);
        String text = latest == null ? "" : latest.getDeletedAt() == null ? preview(latest.getBody()) : "Mesaj șters";
        String questionText = conversation.getItemId() == null ? null : quizItems.findById(conversation.getItemId())
                .map(ro.mathlms.quiz.QuizItem::getStatement).orElse(null);
        Integer questionPoints = conversation.getItemId() == null ? null : quizItems.findById(conversation.getItemId())
                .map(ro.mathlms.quiz.QuizItem::getPoints).orElse(null);
        String officeNote = users.findById(conversation.getTeacherId()).map(User::getOfficeHoursNote).orElse(null);
        return new ConversationDto(conversation.getId(), conversation.getTeacherId(), conversation.getOtherId(),
                conversation.getStudentId(), conversation.getAttemptId(), conversation.getItemId(), conversation.getSubject(),
                conversation.getResolvedAt(), conversation.getLastMessageAt(), contact == null ? "—" : contact.getFullName(),
                text, unread, conversation.getResolvedAt() != null, questionText, questionPoints, officeNote);
    }

    private Conversation requireConversation(Long id) {
        return conversations.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private User requireUser(String email) {
        return users.findByEmail(email).filter(u -> !u.isErased())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private static boolean isTeacher(Role role) { return role == Role.TEACHER || role == Role.ADMIN; }
    private static String preview(String text) { return text == null ? "" : text.length() <= 120 ? text : text.substring(0, 119) + "…"; }
}
