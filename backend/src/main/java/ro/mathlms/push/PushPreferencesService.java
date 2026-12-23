package ro.mathlms.push;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.EnumMap;
import java.util.Map;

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
        return new PreferencesDto(types, user.getQuietFrom().toString(), user.getQuietTo().toString());
    }

    @Transactional
    public PreferencesDto update(String email, PreferencesRequest request) {
        User user = requireUser(email);
        LocalTime from = parseTime(request.quietFrom());
        LocalTime to = parseTime(request.quietTo());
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
        return get(email);
    }

    private User requireUser(String email) {
        return users.findByEmail(email).orElseThrow(() -> new UserNotFoundException("Account not found"));
    }

    private static LocalTime parseTime(String value) {
        try {
            return LocalTime.parse(value);
        } catch (DateTimeParseException | NullPointerException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Orele de liniște se scriu ca 22:00.");
        }
    }

    public record PreferencesRequest(Map<String, Boolean> types, String quietFrom, String quietTo) { }
    public record PreferencesDto(Map<String, Boolean> types, String quietFrom, String quietTo) { }
}
