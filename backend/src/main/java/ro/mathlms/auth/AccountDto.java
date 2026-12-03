package ro.mathlms.auth;

import ro.mathlms.user.Role;

/**
 * What "Contul meu" shows about the signed-in account. {@code hasPassword} decides whether the page offers a password
 * change (and asks for the password before an erasure); {@code googleLinked} says Google sign-in works for it too.
 */
public record AccountDto(
        String email,
        String fullName,
        Role role,
        boolean hasPassword,
        boolean googleLinked,
        /** V88: the guided tour was finished or skipped. */
        boolean tourCompleted,
        /** V88: "Primii pași" was put away on Acasă. */
        boolean checklistHidden,
        /** V88: the Monday summary email is wanted. */
        boolean weeklyDigestEnabled
) {
    public AccountDto(String email, String fullName, Role role, boolean hasPassword, boolean googleLinked) {
        this(email, fullName, role, hasPassword, googleLinked, false, false, true);
    }
}
