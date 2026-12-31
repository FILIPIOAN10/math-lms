package ro.mathlms.push;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.EnumMap;
import java.util.Map;
import java.util.Objects;

@Service
public class PushPreferencesService {
    private final UserRepository users;
    private final NotificationPreferenceRepository preferences;

    public PushPreferencesService(UserRepository users, NotificationPreferenceRepository preferences) {
        this.users = users;
        this.preferences = preferences;
    }

    @Transactional(readOnly = true)
    public PreferencesDto get(String email) {
        User user = requireUser(email);
        Map<String, Boolean> types = new java.util.LinkedHashMap<>();
        for (NotificationType type : NotificationType.values()) types.put(type.name(), true);
        preferences.findAllByUserId(user.getId()).forEach(p -> types.put(p.getType().name(), p.isPushEnabled()));
        return new PreferencesDto(types, user.getQuietFrom().toString(), user.getQuietTo().toString(),
                Objects.toString(user.getStudyReminderAt(), null));
    }

    @Transactional
    public PreferencesDto update(String email, PreferencesRequest request) {
        User user = requireUser(email);
        LocalTime from = parseTime(request.quietFrom(), "Orele de liniște se scriu ca 22:00.");
        LocalTime to = parseTime(request.quietTo(), "Orele de liniște se scriu ca 22:00.");
        LocalTime reminder = request.studyReminderAt() == null || request.studyReminderAt().isBlank() ? null
                : parseTime(request.studyReminderAt(), "Ora de exersat se scrie ca 18:30.");
        if (reminder != null && user.getRole() != Role.STUDENT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Doar elevii își pot alege o oră de exersat.");
        }
        for (NotificationType type : NotificationType.values()) {
            Boolean enabled = request.types().get(type.name());
            if (enabled == null) enabled = preferences.findByUserIdAndType(user.getId(), type)
                    .map(NotificationPreference::isPushEnabled).orElse(true);
            boolean pushEnabled = enabled;
            NotificationPreference preference = preferences.findByUserIdAndType(user.getId(), type)
                    .orElseGet(() -> new NotificationPreference(user.getId(), type, pushEnabled));
            preference.setPushEnabled(pushEnabled);
            preferences.save(preference);
        }
        user.setQuietHours(from, to);
        user.remindAt(reminder);
        return get(email);
    }

    private User requireUser(String email) {
        return users.findByEmail(email).orElseThrow(() -> new UserNotFoundException("Account not found"));
    }

    private static LocalTime parseTime(String value, String help) {
        try {
            return LocalTime.parse(value);
        } catch (DateTimeParseException | NullPointerException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, help);
        }
    }

    /** {@code studyReminderAt}: "18:30", or null for no daily reminder. */
    public record PreferencesRequest(Map<String, Boolean> types, String quietFrom, String quietTo, String studyReminderAt) { }
    public record PreferencesDto(Map<String, Boolean> types, String quietFrom, String quietTo, String studyReminderAt) { }
}
