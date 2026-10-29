import { z } from "@/lib/validation/zod";

/** The sign-up form's own minimum, and the Auth setting to match. */
export const PASSWORD_MIN_LENGTH = 8;

/** Supabase hashes passwords with bcrypt, which reads at most 72 bytes. */
const PASSWORD_MAX_BYTES = 72;

export const PASSWORD_TOO_SHORT = `Choose a stronger password: at least ${PASSWORD_MIN_LENGTH} characters.`;
const PASSWORD_TOO_LONG = `Choose a password of at most ${PASSWORD_MAX_BYTES} characters.`;

export const emailSchema = z.string().trim().email().max(320);

/** A password chosen at sign-up or from a reset link. */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .refine(
    (password) =>
      new TextEncoder().encode(password).length <= PASSWORD_MAX_BYTES,
    "is too long",
  );

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(1024),
});

export const signUpSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
});

/** The message for a refused new password, without repeating it. */
export function newPasswordErrorMessage(error: z.ZodError): string {
  return error.issues[0]?.code === z.ZodIssueCode.custom
    ? PASSWORD_TOO_LONG
    : PASSWORD_TOO_SHORT;
}

/** The sign-up message for a refused field, without repeating its value. */
export function signUpErrorMessage(error: z.ZodError): string {
  return error.issues[0]?.path[0] === "password"
    ? newPasswordErrorMessage(error)
    : "Enter a valid email address.";
}
