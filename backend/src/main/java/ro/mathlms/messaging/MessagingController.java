package ro.mathlms.messaging;

import jakarta.validation.Valid;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.List;

import static ro.mathlms.messaging.MessagingDtos.*;

@RestController
public class MessagingController {
    private final MessagingService service;
    private final MessagingSettingsService settings;

    public MessagingController(MessagingService service, MessagingSettingsService settings) {
        this.service = service;
        this.settings = settings;
    }

    @GetMapping("/api/messages/contacts")
    public List<ContactDto> contacts(Authentication auth) { return service.contacts(auth.getName()); }

    @GetMapping("/api/messages/conversations")
    public List<ConversationDto> conversations(@RequestParam(defaultValue = "all") String filter,
                                               @RequestParam(defaultValue = "0") int page, Authentication auth) {
        return service.list(auth.getName(), filter, page);
    }

    @PostMapping("/api/messages/conversations")
    public ResponseEntity<ConversationDto> start(@RequestBody @Valid ConversationStartRequest request, Authentication auth) {
        return ResponseEntity.status(201).body(service.start(auth.getName(), request));
    }

    @GetMapping("/api/messages/conversations/{id}")
    public ConversationDto conversation(@PathVariable Long id, Authentication auth) {
        return service.conversation(auth.getName(), id);
    }

    @GetMapping("/api/messages/conversations/{id}/messages")
    public List<MessageDto> messages(@PathVariable Long id, @RequestParam(required = false) Long before, Authentication auth) {
        return service.thread(auth.getName(), id, before);
    }

    @PostMapping(value = "/api/messages/conversations/{id}/messages", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<MessageDto> send(@PathVariable Long id, @RequestPart("body") String body,
                                           @RequestPart(value = "images", required = false) List<MultipartFile> images,
                                           Authentication auth) {
        return ResponseEntity.status(201).body(service.send(auth.getName(), id, body, images));
    }

    @PostMapping("/api/messages/conversations/{id}/read")
    public ResponseEntity<Void> read(@PathVariable Long id, Authentication auth) {
        service.markRead(auth.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/messages/conversations/{id}/resolve")
    public ResponseEntity<Void> resolve(@PathVariable Long id, Authentication auth) {
        service.resolve(auth.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/api/messages/conversations/{id}")
    public ResponseEntity<Void> deleteConversation(@PathVariable Long id, Authentication auth) {
        service.deleteConversation(auth.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/api/messages/messages/{messageId}")
    public ResponseEntity<Void> delete(@PathVariable Long messageId, Authentication auth) {
        service.deleteMessage(auth.getName(), messageId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/messages/unread-count")
    public UnreadCount unreadCount(Authentication auth) { return new UnreadCount(service.unreadCount(auth.getName())); }

    @GetMapping("/api/messages/images/{conversationId}/{name}")
    public ResponseEntity<Resource> image(@PathVariable Long conversationId, @PathVariable String name, Authentication auth) throws IOException {
        Resource image = service.image(auth.getName(), conversationId, name);
        MediaType type = MediaTypeFactoryType.fromName(name);
        return ResponseEntity.ok().contentType(type).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + name.replace("\"", "") + "\"")
                .body(image);
    }

    @GetMapping("/api/me/messaging-settings")
    public MessagingSettings messagingSettings(Authentication auth) { return settings.get(auth.getName()); }

    @PutMapping("/api/me/messaging-settings")
    public MessagingSettings updateMessagingSettings(@RequestBody @Valid MessagingSettings request, Authentication auth) {
        return settings.update(auth.getName(), request);
    }

    private static final class MediaTypeFactoryType {
        private static MediaType fromName(String name) {
            return name.toLowerCase().endsWith(".png") ? MediaType.IMAGE_PNG : MediaType.IMAGE_JPEG;
        }
    }
}
