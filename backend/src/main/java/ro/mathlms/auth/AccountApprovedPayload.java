package ro.mathlms.auth;

/** Outbox payload of the "your account was approved" email: the id only, the handler reads the address. */
public record AccountApprovedPayload(Long userId) {
}
