package ro.mathlms.push;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@RestController
public class PushController {
    private final PushProperties properties;
    private final PushSubscriptionService subscriptionService;
    private final PushPreferencesService preferencesService;

    public PushController(PushProperties properties, PushSubscriptionService subscriptionService,
                          PushPreferencesService preferencesService) {
        this.properties = properties;
        this.subscriptionService = subscriptionService;
        this.preferencesService = preferencesService;
    }

    @GetMapping("/api/push/public-key")
    public PublicKeyDto publicKey() {
        if (!properties.enabled()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return new PublicKeyDto(properties.publicKey());
    }

    @PostMapping("/api/push/subscriptions")
    public ResponseEntity<Void> subscribe(@Valid @RequestBody SubscriptionRequest request,
                                           Authentication authentication, HttpServletRequest http) {
        if (!properties.enabled()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        subscriptionService.subscribe(authentication.getName(), request.endpoint(), request.keys().p256dh(),
                request.keys().auth(), http.getHeader("User-Agent"));
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/push/subscriptions")
    public List<PushSubscriptionService.DeviceDto> devices(Authentication authentication) {
        return subscriptionService.devices(authentication.getName());
    }

    @DeleteMapping("/api/push/subscriptions/{id}")
    public ResponseEntity<Void> unsubscribe(@PathVariable Long id, Authentication authentication) {
        subscriptionService.unsubscribe(authentication.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/api/push/subscriptions/current")
    public ResponseEntity<Void> unsubscribeCurrent(@RequestParam String endpoint, Authentication authentication) {
        subscriptionService.unsubscribeEndpoint(authentication.getName(), endpoint);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/me/notification-push")
    public PushPreferencesService.PreferencesDto preferences(Authentication authentication) {
        return preferencesService.get(authentication.getName());
    }

    @PutMapping("/api/me/notification-push")
    public PushPreferencesService.PreferencesDto updatePreferences(
            @RequestBody @Valid PushPreferencesService.PreferencesRequest request, Authentication authentication) {
        if (request.types() == null || request.quietFrom() == null || request.quietTo() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Notification choices and quiet hours are required");
        }
        return preferencesService.update(authentication.getName(), request);
    }

    public record PublicKeyDto(String publicKey) { }
    public record Keys(@NotBlank @Size(max = 200) String p256dh, @NotBlank @Size(max = 100) String auth) { }
    public record SubscriptionRequest(@NotBlank @Size(max = 2048) String endpoint, @NotNull @Valid Keys keys) { }
}
