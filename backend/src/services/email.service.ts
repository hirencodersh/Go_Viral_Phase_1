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
  | "RESEND_VERIFY_FAILED"
  | "RESEND_SEND_FAILED"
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

interface ResendSettings {
  apiKey: string;
  from: string;
  settingsHash: string;
}

type MailTransporter = ReturnType<typeof nodemailer.createTransport>;

const RESEND_API_URL = "https://api.resend.com";
const EMAIL_REQUEST_TIMEOUT_MS = 10_000;
let cachedTransporter: MailTransporter | undefined;
let cachedSettingsHash: string | undefined;
let verifiedSettingsHash: string | undefined;
let verifiedAt = 0;
const VERIFICATION_CACHE_MS = 60 * 1000;

class ResendApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly providerMessage?: string
  ) {
    super(`Resend API returned HTTP ${status}.`);
    this.name = "ResendApiError";
  }
}

const getSafeResendMessage = (body: unknown): string | undefined => {
  if (
    typeof body !== "object" ||
    body === null ||
    !("message" in body) ||
    typeof body.message !== "string"
  ) {
    return undefined;
  }

  const message = body.message
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[address]")
    .replace(/\bre_[A-Za-z0-9_-]{8,}\b/g, "[redacted]")
    .replace(/\bhttps?:\/\/\S+/gi, "[url]")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  return message || undefined;
};

const getResendApiError = async (
  response: Response
): Promise<ResendApiError> => {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return new ResendApiError(response.status);
  }

  return new ResendApiError(
    response.status,
    getSafeResendMessage(body)
  );
};

const hasResendApiKey = (): boolean =>
  Boolean(process.env.RESEND_API_KEY?.trim());

const getResendSettings = (): ResendSettings => {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    throw new EmailServiceError(
      "EMAIL_UNKNOWN_ERROR",
      "RESEND_API_KEY is missing."
    );
  }

  const from = process.env.SMTP_FROM?.trim();
  if (!from) {
    throw new EmailServiceError(
      "SMTP_FROM_MISSING",
      "SMTP_FROM must be a sender address verified with Resend."
    );
  }

  const settingsHash = createHash("sha256")
    .update(["resend", apiKey, from].join("\0"))
    .digest("hex");

  return { apiKey, from, settingsHash };
};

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

const getResendErrorDetails = (error: unknown): string =>
  error instanceof ResendApiError
    ? [
        `HTTP ${error.status}`,
        error.providerMessage ? `provider=${error.providerMessage}` : undefined,
      ]
        .filter(Boolean)
        .join(", ")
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
    if (hasResendApiKey()) {
      const { apiKey, settingsHash } = getResendSettings();
      if (
        verifiedSettingsHash === settingsHash &&
        Date.now() - verifiedAt < VERIFICATION_CACHE_MS
      ) {
        return;
      }

      try {
        const response = await fetch(`${RESEND_API_URL}/domains`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(EMAIL_REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) {
          throw await getResendApiError(response);
        }
        verifiedSettingsHash = settingsHash;
        verifiedAt = Date.now();
      } catch (error) {
        verifiedSettingsHash = undefined;
        verifiedAt = 0;
        console.error(
          `Resend API connection verification failed (${getResendErrorDetails(error)}).`
        );
        throw new EmailServiceError(
          "RESEND_VERIFY_FAILED",
          "Unable to verify the Resend email connection."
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
    if (hasResendApiKey()) {
      const { apiKey, from } = getResendSettings();
      try {
        const response = await fetch(`${RESEND_API_URL}/emails`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ...message, from }),
          signal: AbortSignal.timeout(EMAIL_REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) {
          throw await getResendApiError(response);
        }
      } catch (error) {
        console.error(
          `Resend email delivery failed (${getResendErrorDetails(error)}).`
        );
        throw new EmailServiceError(
          "RESEND_SEND_FAILED",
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
