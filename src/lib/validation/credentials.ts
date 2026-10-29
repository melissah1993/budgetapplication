import { z } from "@/lib/validation/zod";

/** The sign-up form's own minimum, and the Auth setting to match. */
export const PASSWORD_MIN_LENGTH = 8;

/** Supabase hashes passwords with bcrypt, which reads at most 72 bytes. */
const PASSWORD_MAX_BYTES = 72;

const emailSchema = z.string().trim().email().max(320);

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(1024),
});

export const signUpSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH)
    .refine(
      (password) =>
        new TextEncoder().encode(password).length <= PASSWORD_MAX_BYTES,
      "is too long",
    ),
});

/** The sign-up message for a refused field, without repeating its value. */
export function signUpErrorMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (issue?.path[0] === "password") {
    return issue.code === z.ZodIssueCode.too_small
      ? `Choose a stronger password: at least ${PASSWORD_MIN_LENGTH} characters.`
      : `Choose a password of at most ${PASSWORD_MAX_BYTES} characters.`;
  }
  return "Enter a valid email address.";
}
