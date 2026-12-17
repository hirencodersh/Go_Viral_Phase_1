import { createHash } from "crypto";
import nodemailer from "nodemailer";

export type EmailServiceErrorCode =
  | "SMTP_HOST_MISSING"
  | "SMTP_USER_MISSING"
  | "SMTP_PASSWORD_MISSING"
  | "SMTP_GMAIL_APP_PASSWORD_INVALID"
  | "SMTP_FROM_MISSING"
  | "SMTP_PORT_INVALID"
  | "SMTP_SECURE_INVALID"
  | "SMTP_TLS_MODE_INVALID"
  | "SMTP_VERIFY_FAILED"
  | "SMTP_SEND_FAILED"
  | "AGENTMAIL_API_KEY_MISSING"
  | "AGENTMAIL_INBOX_ID_MISSING"
  | "AGENTMAIL_VERIFY_FAILED"
  | "AGENTMAIL_SEND_FAILED"
  | "BREVO_VERIFY_FAILED"
  | "BREVO_SEND_FAILED"
  | "EMAIL_UNKNOWN_ERROR";

export class EmailServiceError extends Error {
  constructor(
    public readonly code: EmailServiceErrorCode,
    message: string
  ) {
    super(message);
    this.name = "EmailServiceError";
  }
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
}

interface BrevoSettings {
  apiKey: string;
  from: string;
  settingsHash: string;
}

interface AgentMailSettings {
  apiKey: string;
  inboxId: string;
  settingsHash: string;
}

type MailTransporter = ReturnType<typeof nodemailer.createTransport>;

const AGENTMAIL_API_URL = "https://api.agentmail.to/v0";
const BREVO_API_URL = "https://api.brevo.com/v3";
const EMAIL_REQUEST_TIMEOUT_MS = 10_000;
let cachedTransporter: MailTransporter | undefined;
let cachedSettingsHash: string | undefined;
let verifiedSettingsHash: string | undefined;
let verifiedAt = 0;
const VERIFICATION_CACHE_MS = 60 * 1000;

class BrevoApiError extends Error {
  constructor(
    public readonly status: number
  ) {
    super(`Brevo API returned HTTP ${status}.`);
    this.name = "BrevoApiError";
  }
}

class AgentMailApiError extends Error {
  constructor(
    public readonly status: number
  ) {
    super(`AgentMail API returned HTTP ${status}.`);
    this.name = "AgentMailApiError";
  }
}

const hasAgentMailApiKey = (): boolean =>
  Boolean(process.env.AGENTMAIL_API_KEY?.trim());

const hasBrevoApiKey = (): boolean =>
  Boolean(process.env.BREVO_API_KEY?.trim());

const getAgentMailSettings = (): AgentMailSettings => {
  const apiKey = process.env.AGENTMAIL_API_KEY?.trim();
  if (!apiKey) {
    throw new EmailServiceError(
      "AGENTMAIL_API_KEY_MISSING",
      "AGENTMAIL_API_KEY is missing."
    );
  }

  const inboxId = process.env.AGENTMAIL_INBOX_ID?.trim();
  if (!inboxId) {
    throw new EmailServiceError(
      "AGENTMAIL_INBOX_ID_MISSING",
      "AGENTMAIL_INBOX_ID is missing."
    );
  }

  const settingsHash = createHash("sha256")
    .update(["agentmail", apiKey, inboxId].join("\0"))
    .digest("hex");

  return { apiKey, inboxId, settingsHash };
};

const getBrevoSettings = (): BrevoSettings => {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  if (!apiKey) {
    throw new EmailServiceError(
      "EMAIL_UNKNOWN_ERROR",
      "BREVO_API_KEY is missing."
    );
  }

  const from = process.env.SMTP_FROM?.trim();
  if (!from) {
    throw new EmailServiceError(
      "SMTP_FROM_MISSING",
      "SMTP_FROM must be a sender address verified with Brevo."
    );
  }

  const settingsHash = createHash("sha256")
    .update(["brevo", apiKey, from].join("\0"))
    .digest("hex");

  return { apiKey, from, settingsHash };
};

const parseSender = (from: string): { email: string; name?: string } => {
  const match = from.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/);
  if (!match) {
    return { email: from };
  }

  const name = match[1].trim().replace(/^["']|["']$/g, "");
  return {
    email: match[2].trim(),
    ...(name ? { name } : {}),
  };
};

const getBrevoApiError = (response: Response): BrevoApiError =>
  new BrevoApiError(response.status);

const getAgentMailApiError = (response: Response): AgentMailApiError =>
  new AgentMailApiError(response.status);

const getSmtpSettings = (): SmtpSettings => {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) {
    throw new EmailServiceError("SMTP_HOST_MISSING", "SMTP_HOST is missing.");
  }

  const user = process.env.SMTP_USER?.trim();
  if (!user) {
    throw new EmailServiceError("SMTP_USER_MISSING", "SMTP_USER is missing.");
  }

  const configuredPassword =
    process.env.SMTP_PASS ||
    process.env.SMTP_PASSWORD ||
    "";
  if (!configuredPassword.trim()) {
    throw new EmailServiceError(
      "SMTP_PASSWORD_MISSING",
      "SMTP_PASS is missing."
    );
  }
  // Google displays App Passwords in groups separated by spaces. Remove those
  // spaces before AUTH and fail early when a normal account password was used.
  const password =
    host.toLowerCase() === "smtp.gmail.com"
      ? configuredPassword.replace(/\s+/g, "")
      : configuredPassword.trim();
  if (host.toLowerCase() === "smtp.gmail.com" && password.length !== 16) {
    throw new EmailServiceError(
      "SMTP_GMAIL_APP_PASSWORD_INVALID",
      "Gmail SMTP requires a 16-character Google App Password."
    );
  }

  const from = process.env.SMTP_FROM?.trim();

  const rawPort = process.env.SMTP_PORT?.trim();
  const port = rawPort ? Number(rawPort) : 587;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new EmailServiceError(
      "SMTP_PORT_INVALID",
      "SMTP_PORT must be a valid port number."
    );
  }

  const secureValue = process.env.SMTP_SECURE?.trim().toLowerCase();
  if (secureValue && secureValue !== "true" && secureValue !== "false") {
    throw new EmailServiceError(
      "SMTP_SECURE_INVALID",
      "SMTP_SECURE must be true or false."
    );
  }

  const secure = secureValue ? secureValue === "true" : port === 465;
  if ((port === 465 && !secure) || (port === 587 && secure)) {
    throw new EmailServiceError(
      "SMTP_TLS_MODE_INVALID",
      "Use secure TLS for port 465 and STARTTLS for port 587."
    );
  }

  return {
    host,
    port,
    secure,
    user,
    password,
    from: from || user,
  };
};

const getTransport = (): {
  from: string;
  settingsHash: string;
  transporter: MailTransporter;
} => {
  const settings = getSmtpSettings();
  const settingsHash = createHash("sha256")
    .update(
      [
        settings.host,
        settings.port,
        settings.secure,
        settings.user,
        settings.password,
        settings.from,
      ].join("\0")
    )
    .digest("hex");

  if (!cachedTransporter || cachedSettingsHash !== settingsHash) {
    cachedTransporter = nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.secure,
      requireTLS: settings.port === 587,
      auth: { user: settings.user, pass: settings.password },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    cachedSettingsHash = settingsHash;
  }

  return {
    from: settings.from,
    settingsHash,
    transporter: cachedTransporter,
  };
};

const getBrevoErrorDetails = (error: unknown): string =>
  error instanceof BrevoApiError
    ? `HTTP ${error.status}`
    : getSafeTransportErrorDetails(error);

const getAgentMailErrorDetails = (error: unknown): string =>
  error instanceof AgentMailApiError
    ? `HTTP ${error.status}`
    : getSafeTransportErrorDetails(error);

const getSafeTransportErrorCode = (error: unknown): string => {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return "UNKNOWN";
  }
  const code = error.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,48}$/.test(code)
    ? code
    : "UNKNOWN";
};

const getSafeTransportErrorDetails = (error: unknown): string => {
  const details = [getSafeTransportErrorCode(error)];
  if (typeof error !== "object" || error === null) {
    return details.join(", ");
  }

  if ("command" in error && typeof error.command === "string") {
    const command = error.command.toUpperCase();
    if (/^[A-Z ]{1,32}$/.test(command)) {
      details.push(`command=${command}`);
    }
  }
  if (
    "responseCode" in error &&
    typeof error.responseCode === "number" &&
    Number.isInteger(error.responseCode)
  ) {
    details.push(`response=${error.responseCode}`);
  }
  if ("response" in error && typeof error.response === "string") {
    const response = error.response
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[address]")
      .replace(/\bhttps?:\/\/\S+/gi, "[url]")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
    if (response) {
      details.push(`provider=${response}`);
    }
  }

  return details.join(", ");
};

export const getEmailServiceErrorCode = (
  error: unknown
): EmailServiceErrorCode =>
  error instanceof EmailServiceError ? error.code : "EMAIL_UNKNOWN_ERROR";

export const emailService = {
  async verifyEmailConnection(): Promise<void> {
    if (hasAgentMailApiKey()) {
      const { apiKey, inboxId, settingsHash } = getAgentMailSettings();
      if (
        verifiedSettingsHash === settingsHash &&
        Date.now() - verifiedAt < VERIFICATION_CACHE_MS
      ) {
        return;
      }

      try {
        const response = await fetch(
          `${AGENTMAIL_API_URL}/inboxes/${encodeURIComponent(inboxId)}`,
          {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(EMAIL_REQUEST_TIMEOUT_MS),
          }
        );
        if (!response.ok) {
          throw getAgentMailApiError(response);
        }
        verifiedSettingsHash = settingsHash;
        verifiedAt = Date.now();
      } catch (error) {
        verifiedSettingsHash = undefined;
        verifiedAt = 0;
        console.error(
          `AgentMail API connection verification failed (${getAgentMailErrorDetails(error)}).`
        );
        throw new EmailServiceError(
          "AGENTMAIL_VERIFY_FAILED",
          "Unable to verify the AgentMail email connection."
        );
      }
      return;
    }

    if (hasBrevoApiKey()) {
      const { apiKey, settingsHash } = getBrevoSettings();
      if (
        verifiedSettingsHash === settingsHash &&
        Date.now() - verifiedAt < VERIFICATION_CACHE_MS
      ) {
        return;
      }

      try {
        const response = await fetch(`${BREVO_API_URL}/account`, {
          headers: { "api-key": apiKey },
          signal: AbortSignal.timeout(EMAIL_REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) {
          throw getBrevoApiError(response);
        }
        verifiedSettingsHash = settingsHash;
        verifiedAt = Date.now();
      } catch (error) {
        verifiedSettingsHash = undefined;
        verifiedAt = 0;
        console.error(
          `Brevo API connection verification failed (${getBrevoErrorDetails(error)}).`
        );
        throw new EmailServiceError(
          "BREVO_VERIFY_FAILED",
          "Unable to verify the Brevo email connection."
        );
      }
      return;
    }

    const { settingsHash, transporter } = getTransport();
    if (
      verifiedSettingsHash === settingsHash &&
      Date.now() - verifiedAt < VERIFICATION_CACHE_MS
    ) {
      return;
    }

    try {
      await transporter.verify();
      verifiedSettingsHash = settingsHash;
      verifiedAt = Date.now();
    } catch (error) {
      verifiedSettingsHash = undefined;
      verifiedAt = 0;
      console.error(
        `SMTP connection verification failed (${getSafeTransportErrorDetails(error)}).`
      );
      throw new EmailServiceError(
        "SMTP_VERIFY_FAILED",
        "Unable to verify the outgoing email connection."
      );
    }
  },

  async sendEmail(message: EmailMessage): Promise<void> {
    if (hasAgentMailApiKey()) {
      const { apiKey, inboxId } = getAgentMailSettings();
      try {
        const response = await fetch(
          `${AGENTMAIL_API_URL}/inboxes/${encodeURIComponent(inboxId)}/messages/send`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              to: message.to,
              subject: message.subject,
              text: message.text,
              html: message.html,
            }),
            signal: AbortSignal.timeout(EMAIL_REQUEST_TIMEOUT_MS),
          }
        );
        if (!response.ok) {
          throw getAgentMailApiError(response);
        }
      } catch (error) {
        console.error(
          `AgentMail email delivery failed (${getAgentMailErrorDetails(error)}).`
        );
        throw new EmailServiceError(
          "AGENTMAIL_SEND_FAILED",
          "Unable to send the email."
        );
      }
      return;
    }

    if (hasBrevoApiKey()) {
      const { apiKey, from } = getBrevoSettings();
      try {
        const response = await fetch(`${BREVO_API_URL}/smtp/email`, {
          method: "POST",
          headers: {
            "api-key": apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sender: parseSender(from),
            to: [{ email: message.to }],
            subject: message.subject,
            textContent: message.text,
            htmlContent: message.html,
          }),
          signal: AbortSignal.timeout(EMAIL_REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) {
          throw getBrevoApiError(response);
        }
      } catch (error) {
        console.error(
          `Brevo email delivery failed (${getBrevoErrorDetails(error)}).`
        );
        throw new EmailServiceError(
          "BREVO_SEND_FAILED",
          "Unable to send the email."
        );
      }
      return;
    }

    const { from, transporter } = getTransport();
    try {
      const result = await transporter.sendMail({ ...message, from });
      if (Array.isArray(result.rejected) && result.rejected.length > 0) {
        console.error("SMTP email delivery failed (recipient rejected).");
        throw new EmailServiceError(
          "SMTP_SEND_FAILED",
          "The mail provider rejected the recipient."
        );
      }
    } catch (error) {
      if (error instanceof EmailServiceError) {
        throw error;
      }
      console.error(
        `SMTP email delivery failed (${getSafeTransportErrorDetails(error)}).`
      );
      throw new EmailServiceError(
        "SMTP_SEND_FAILED",
        "Unable to send the email." 
      );
    }
  },
};
