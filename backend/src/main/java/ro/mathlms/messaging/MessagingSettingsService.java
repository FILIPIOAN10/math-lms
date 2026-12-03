package ro.mathlms.messaging;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

@Service
public class MessagingSettingsService {
    private final UserRepository users;
    public MessagingSettingsService(UserRepository users) { this.users = users; }

    @Transactional(readOnly = true)
    public MessagingDtos.MessagingSettings get(String email) {
        User user = requireTeacher(email);
        return new MessagingDtos.MessagingSettings(user.isMessagesFromParents(), user.isParentsOfficeHoursOnly(), user.getOfficeHoursNote());
    }

    @Transactional
    public MessagingDtos.MessagingSettings update(String email, MessagingDtos.MessagingSettings request) {
        User user = requireTeacher(email);
        String note = request.officeHoursNote() == null ? null : request.officeHoursNote().strip();
        if (note != null && note.length() > 120) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Nota poate avea cel mult 120 de caractere.");
        user.setMessagingPreferences(request.messagesFromParents(), request.parentsOfficeHoursOnly(), note);
        return get(email);
    }

    private User requireTeacher(String email) {
        User user = users.findByEmail(email).orElseThrow(() -> new UserNotFoundException("Account not found"));
        if (user.getRole() != Role.TEACHER && user.getRole() != Role.ADMIN) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return user;
    }
}
