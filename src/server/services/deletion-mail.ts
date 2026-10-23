import { connect } from "node:net";
import {
  DELETION_CONFIRMATION,
  isSafeMailbox,
} from "@/server/services/deletion-confirmation";

/**
 * Best-effort notice. The account is already deleted before this runs.
 * Nothing is sent unless ACCOUNT_DELETION_SMTP_HOST is set, and a failure
 * here does not bring the account back.
 */
export async function sendDeletionConfirmation(to: string): Promise<void> {
  const host = process.env.ACCOUNT_DELETION_SMTP_HOST;
  if (!host || !isSafeMailbox(to)) return;

  const port = Number(process.env.ACCOUNT_DELETION_SMTP_PORT ?? "25");
  const { subject, text } = DELETION_CONFIRMATION;
  const payload = [
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    text,
    ".",
  ].join("\r\n");

  await new Promise<void>((resolve, reject) => {
    const socket = connect({ host, port });
    let step = 0;
    const commands = [
      "EHLO mission-control\r\n",
      "MAIL FROM:<no-reply@localhost>\r\n",
      `RCPT TO:<${to}>\r\n`,
      "DATA\r\n",
      `${payload}\r\n`,
      "QUIT\r\n",
    ];
    const finish = (error?: Error) => {
      socket.destroy();
      if (error) reject(error);
      else resolve();
    };
    socket.setTimeout(1500, () => finish(new Error("smtp timeout")));
    socket.on("error", finish);
    socket.on("data", () => {
      const command = commands[step];
      step += 1;
      if (!command) {
        finish();
        return;
      }
      socket.write(command);
    });
  });
}
