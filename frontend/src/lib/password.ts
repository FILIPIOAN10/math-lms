/** BCrypt, which hashes the passwords, takes at most 72 bytes; the server refuses more (FitsBcrypt.java). */
const MAX_BYTES = 72

/** Said by every form that sets a password. A letter such as „ș” takes two bytes, so it counts twice. */
export const PASSWORD_TOO_LONG =
  'Parola aleasă e prea lungă: poate avea cel mult 72 de caractere, iar o literă cu diacritice se numără ca două.'

/** Whether the server would refuse this new password as too long. Asked in the form: its answer names no field. */
export function isPasswordTooLong(password: string): boolean {
  return new TextEncoder().encode(password).length > MAX_BYTES
}
