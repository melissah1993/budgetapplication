const REDACTED = "[REDACTED]";

const SENSITIVE_KEYS = [
  "description",
  "accountNumber",
  "balance",
  "balanceCents",
  "amountCents",
  "csv",
  "rawData",
];

export function safeLog(message: string, metadata?: Record<string, unknown>) {
  if (process.env.NODE_ENV === "production" && metadata) {
    const redacted = Object.fromEntries(
      Object.entries(metadata).map(([key, value]) => [
        key,
        SENSITIVE_KEYS.some((sensitive) =>
          key.toLowerCase().includes(sensitive.toLowerCase()),
        )
          ? REDACTED
          : value,
      ]),
    );
    console.info(message, redacted);
    return;
  }

  if (metadata) {
    console.info(message, metadata);
  } else {
    console.info(message);
  }
}
