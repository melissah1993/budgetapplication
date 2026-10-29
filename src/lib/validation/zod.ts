/**
 * The one place `zod` is imported (`eslint.config.mjs` enforces it), so every
 * schema runs with the error map below.
 *
 * Zod's default messages can repeat the input — an invalid option reads
 * "received 'xyz'". These never do: they describe what was expected using
 * only the schema's own bounds, so a validation message is safe to show, to
 * return from a server action, or to log (rules.md Security #7, #17).
 *
 * Messages written on a schema (`.min(1, "is required")`, `addIssue`) take
 * precedence over this map, as Zod defines.
 */
// eslint-disable-next-line no-restricted-imports -- the sanctioned import
import { z } from "zod";

function sizeMessage(
  direction: "at least" | "at most",
  kind: string,
  bound: number | bigint,
): string {
  switch (kind) {
    case "string":
      return `must be ${direction} ${bound} characters`;
    case "array":
    case "set":
      return `must have ${direction} ${bound} entries`;
    case "date":
      return direction === "at least" ? "is too early" : "is too late";
    default:
      return `must be ${direction} ${bound}`;
  }
}

export const safeErrorMap: z.ZodErrorMap = (issue) => {
  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      return {
        message:
          issue.received === "undefined" ? "is required" : "has the wrong type",
      };
    case z.ZodIssueCode.invalid_literal:
    case z.ZodIssueCode.invalid_enum_value:
    case z.ZodIssueCode.invalid_union:
    case z.ZodIssueCode.invalid_union_discriminator:
      return { message: "is not one of the allowed values" };
    case z.ZodIssueCode.invalid_string:
      return { message: "is not in the expected format" };
    case z.ZodIssueCode.invalid_date:
      return { message: "is not a valid date" };
    case z.ZodIssueCode.too_small:
      return { message: sizeMessage("at least", issue.type, issue.minimum) };
    case z.ZodIssueCode.too_big:
      return { message: sizeMessage("at most", issue.type, issue.maximum) };
    case z.ZodIssueCode.unrecognized_keys:
      return { message: "has fields that are not accepted" };
    case z.ZodIssueCode.not_multiple_of:
      return { message: "is not a valid increment" };
    case z.ZodIssueCode.not_finite:
      return { message: "must be a finite number" };
    default:
      return { message: "is not valid" };
  }
};

z.setErrorMap(safeErrorMap);

/**
 * An array refused by its length before any entry is checked. Zod checks
 * every entry of an over-long array anyway and keeps an issue for each one
 * that fails, so a crafted request with a few million bad entries can run
 * the server out of memory (GHSA-mrhx-c7xc-m3w5). Use this for every array
 * that arrives in a request.
 */
export function boundedArray<T extends z.ZodTypeAny>(
  item: T,
  bounds: { max: number; min?: number; maxMessage?: string },
): z.ZodType<z.output<T>[], z.ZodTypeDef, z.input<T>[]> {
  const array = z
    .array(item)
    .min(bounds.min ?? 0)
    .max(bounds.max, bounds.maxMessage);
  const guarded = z
    .unknown()
    .superRefine((value, ctx) => {
      if (Array.isArray(value) && value.length > bounds.max) {
        ctx.addIssue({
          code: z.ZodIssueCode.too_big,
          type: "array",
          maximum: bounds.max,
          inclusive: true,
          ...(bounds.maxMessage ? { message: bounds.maxMessage } : {}),
        });
      }
    })
    // A refused length stops here: a pipe does not run its second schema
    // after the first one reports an issue.
    .pipe(array);
  // The pipe accepts anything and hands it to the array schema, so callers
  // still send, and get back, the array's own types.
  return guarded as unknown as z.ZodType<
    z.output<T>[],
    z.ZodTypeDef,
    z.input<T>[]
  >;
}

export { z };
