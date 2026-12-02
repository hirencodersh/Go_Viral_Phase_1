import nodemailer from "nodemailer";
import {
  emailService,
} from "../src/services/email.service";

jest.mock("nodemailer", () => ({
  createTransport: jest.fn(),
}));

const createTransportMock = nodemailer.createTransport as jest.Mock;
const fetchMock = jest.spyOn(globalThis, "fetch");
const mailTransport = {
  verify: jest.fn(),
  sendMail: jest.fn(),
  close: jest.fn(),
};

let hostCounter = 0;

describe("Reusable email service", () => {
  beforeEach(() => {
    hostCounter += 1;
    process.env.SMTP_HOST = `smtp-${hostCounter}.example.test`;
    process.env.SMTP_PORT = "587";
    process.env.SMTP_SECURE = "false";
    process.env.SMTP_USER = "sender@example.test";
    process.env.SMTP_PASS = "test-app-password";
    process.env.SMTP_FROM = "Socially <sender@example.test>";
    delete process.env.SMTP_PASSWORD;
    delete process.env.AGENTMAIL_API_KEY;
    delete process.env.AGENTMAIL_INBOX_ID;
    delete process.env.BREVO_API_KEY;
    mailTransport.verify.mockReset().mockResolvedValue(true);
    mailTransport.sendMail.mockReset().mockResolvedValue({});
    mailTransport.close.mockReset();
    createTransportMock.mockReset().mockReturnValue(mailTransport);
    fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
  });

  it.each([
    ["SMTP_HOST", "SMTP_HOST_MISSING"],
    ["SMTP_USER", "SMTP_USER_MISSING"],
    ["SMTP_PASS", "SMTP_PASSWORD_MISSING"],
  ] as const)("validates missing %s without creating a transporter", async (key, code) => {
    delete process.env[key];

    await expect(
      emailService.sendEmail({
        to: "person@example.test",
        subject: "Test",
        text: "Plain text",
        html: "<p>HTML</p>",
      })
    ).rejects.toMatchObject({ code });

    expect(createTransportMock).not.toHaveBeenCalled();
  });

  it("creates and reuses an authenticated STARTTLS transporter", async () => {
    const message = {
      to: "person@example.test",
      subject: "Test",
      text: "Plain text",
      html: "<p>HTML</p>",
    };

    await emailService.sendEmail(message);
    await emailService.sendEmail(message);

    expect(createTransportMock).toHaveBeenCalledTimes(1);
    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        host: process.env.SMTP_HOST,
        port: 587,
        secure: false,
        requireTLS: true,
        auth: {
          user: "sender@example.test",
          pass: "test-app-password",
        },
      })
    );
    expect(mailTransport.sendMail).toHaveBeenCalledWith({
      ...message,
      from: "Socially <sender@example.test>",
    });
  });

  it("treats a provider-rejected recipient as a delivery failure", async () => {
    mailTransport.sendMail.mockResolvedValue({ rejected: ["person@example.test"] });
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(emailService.sendEmail({
      to: "person@example.test",
      subject: "Test",
      text: "Plain text",
      html: "<p>HTML</p>",
    })).rejects.toMatchObject({ code: "SMTP_SEND_FAILED" });

    expect(errorLog).toHaveBeenCalledWith("SMTP email delivery failed (recipient rejected).");
    errorLog.mockRestore();
  });

  it("uses secure TLS for SMTP port 465", async () => {
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_PORT = "465";
    process.env.SMTP_SECURE = "true";
    process.env.SMTP_PASS = "abcdefghijklmnop";

    await emailService.verifyEmailConnection();

    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        requireTLS: false,
      })
    );
    expect(mailTransport.verify).toHaveBeenCalledTimes(1);
  });

  it("verifies Brevo through its HTTPS API", async () => {
    process.env.BREVO_API_KEY = "brevo_test_api_key";

    await emailService.verifyEmailConnection();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.brevo.com/v3/account",
      expect.objectContaining({
        headers: { "api-key": "brevo_test_api_key" },
      })
    );
    expect(createTransportMock).not.toHaveBeenCalled();
  });

  it("verifies AgentMail using the configured inbox", async () => {
    process.env.AGENTMAIL_API_KEY = "agentmail_test_api_key";
    process.env.AGENTMAIL_INBOX_ID = "reset@agentmail.to";

    await emailService.verifyEmailConnection();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.agentmail.to/v0/inboxes/reset%40agentmail.to",
      expect.objectContaining({
        headers: { Authorization: "Bearer agentmail_test_api_key" },
      })
    );
    expect(createTransportMock).not.toHaveBeenCalled();
  });

  it("sends AgentMail email through the configured inbox", async () => {
    process.env.AGENTMAIL_API_KEY = "agentmail_test_api_key";
    process.env.AGENTMAIL_INBOX_ID = "reset@agentmail.to";
    process.env.BREVO_API_KEY = "brevo_test_api_key";
    const message = {
      to: "person@example.test",
      subject: "Test",
      text: "Plain text",
      html: "<p>HTML</p>",
    };

    await emailService.sendEmail(message);

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.agentmail.to/v0/inboxes/reset%40agentmail.to/messages/send",
      expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer agentmail_test_api_key",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(message),
      })
    );
    expect(createTransportMock).not.toHaveBeenCalled();
  });

  it("reports AgentMail verification failures without logging the API key", async () => {
    process.env.AGENTMAIL_API_KEY = "agentmail_test_invalid_key";
    process.env.AGENTMAIL_INBOX_ID = "reset@agentmail.to";
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(emailService.verifyEmailConnection()).rejects.toMatchObject({
      code: "AGENTMAIL_VERIFY_FAILED",
    });

    expect(errorLog).toHaveBeenCalledWith(
      "AgentMail API connection verification failed (HTTP 401)."
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("agentmail_test_invalid_key");
    errorLog.mockRestore();
  });

  it("requires an inbox ID when using AgentMail", async () => {
    process.env.AGENTMAIL_API_KEY = "agentmail_test_api_key";
    delete process.env.AGENTMAIL_INBOX_ID;

    await expect(
      emailService.sendEmail({
        to: "person@example.test",
        subject: "Test",
        text: "Plain text",
        html: "<p>HTML</p>",
      })
    ).rejects.toMatchObject({ code: "AGENTMAIL_INBOX_ID_MISSING" });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends Brevo email through its HTTPS API", async () => {
    process.env.BREVO_API_KEY = "brevo_test_api_key";
    const message = {
      to: "person@example.test",
      subject: "Test",
      text: "Plain text",
      html: "<p>HTML</p>",
    };

    await emailService.sendEmail(message);

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.brevo.com/v3/smtp/email",
      expect.objectContaining({
        method: "POST",
        headers: {
          "api-key": "brevo_test_api_key",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { email: "sender@example.test", name: "Socially" },
          to: [{ email: message.to }],
          subject: message.subject,
          textContent: message.text,
          htmlContent: message.html,
        }),
      })
    );
    expect(createTransportMock).not.toHaveBeenCalled();
  });

  it("reports Brevo verification failures without logging the API key", async () => {
    process.env.BREVO_API_KEY = "brevo_test_invalid_key";
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(emailService.verifyEmailConnection()).rejects.toMatchObject({
      code: "BREVO_VERIFY_FAILED",
    });

    expect(errorLog).toHaveBeenCalledWith(
      "Brevo API connection verification failed (HTTP 401)."
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("brevo_test_invalid_key");
    errorLog.mockRestore();
  });

  it("reports Brevo send failures without logging the API key", async () => {
    process.env.BREVO_API_KEY = "brevo_test_send_failure";
    fetchMock.mockResolvedValue(new Response(null, { status: 403 }));
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      emailService.sendEmail({
        to: "person@example.test",
        subject: "Test",
        text: "Plain text",
        html: "<p>HTML</p>",
      })
    ).rejects.toMatchObject({ code: "BREVO_SEND_FAILED" });

    expect(errorLog).toHaveBeenCalledWith(
      "Brevo email delivery failed (HTTP 403)."
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("brevo_test_send_failure");
    errorLog.mockRestore();
  });

  it("requires a configured sender address when using Brevo", async () => {
    process.env.BREVO_API_KEY = "brevo_test_api_key";
    delete process.env.SMTP_FROM;

    await expect(
      emailService.sendEmail({
        to: "person@example.test",
        subject: "Test",
        text: "Plain text",
        html: "<p>HTML</p>",
      })
    ).rejects.toMatchObject({ code: "SMTP_FROM_MISSING" });

    expect(createTransportMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("supports the previous SMTP_PASSWORD environment variable name", async () => {
    delete process.env.SMTP_PASS;
    process.env.SMTP_PASSWORD = "legacy-app-password";

    await emailService.verifyEmailConnection();

    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        auth: {
          user: "sender@example.test",
          pass: "legacy-app-password",
        },
      })
    );
  });

  it("reports SMTP verification failures without logging sensitive details", async () => {
    mailTransport.verify.mockRejectedValue(
      Object.assign(new Error("authentication failed"), { code: "EAUTH" })
    );
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(emailService.verifyEmailConnection()).rejects.toMatchObject({
      code: "SMTP_VERIFY_FAILED",
    });

    expect(errorLog).toHaveBeenCalledWith(
      "SMTP connection verification failed (EAUTH)."
    );
    errorLog.mockRestore();
  });

  it("reports send failures without exposing SMTP credentials", async () => {
    mailTransport.sendMail.mockRejectedValue(
      Object.assign(new Error("authentication failed"), { code: "EAUTH" })
    );
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      emailService.sendEmail({
        to: "person@example.test",
        subject: "Test",
        text: "Plain text",
        html: "<p>HTML</p>",
      })
    ).rejects.toMatchObject({ code: "SMTP_SEND_FAILED" });

    expect(errorLog).toHaveBeenCalledWith("SMTP email delivery failed (EAUTH).");
    errorLog.mockRestore();
  });

  it("logs safe SMTP envelope rejection details without exposing addresses", async () => {
    mailTransport.sendMail.mockRejectedValue(
      Object.assign(new Error("sender or recipient was rejected"), {
        code: "EENVELOPE",
        command: "RCPT TO",
        responseCode: 550,
        response: "550 Rejected recipient secret@example.com",
      })
    );
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      emailService.sendEmail({
        to: "person@example.test",
        subject: "Test",
        text: "Plain text",
        html: "<p>HTML</p>",
      })
    ).rejects.toMatchObject({ code: "SMTP_SEND_FAILED" });

    expect(errorLog).toHaveBeenCalledWith(
      "SMTP email delivery failed (EENVELOPE, command=RCPT TO, response=550, provider=550 Rejected recipient [address])."
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("secret@example.com");
    errorLog.mockRestore();
  });

  it("logs sanitized DATA rejection reasons for SMTP delivery failures", async () => {
    mailTransport.sendMail.mockRejectedValue(
      Object.assign(new Error("message rejected"), {
        code: "EMESSAGE",
        command: "DATA",
        responseCode: 550,
        response:
          "550-5.7.26 Message rejected for sender@example.com. See https://mail.example.test/help",
      })
    );
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      emailService.sendEmail({
        to: "person@example.test",
        subject: "Test",
        text: "Plain text",
        html: "<p>HTML</p>",
      })
    ).rejects.toMatchObject({ code: "SMTP_SEND_FAILED" });

    expect(errorLog).toHaveBeenCalledWith(
      "SMTP email delivery failed (EMESSAGE, command=DATA, response=550, provider=550-5.7.26 Message rejected for [address]. See [url])."
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("sender@example.com");
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("mail.example.test");
    errorLog.mockRestore();
  });
});
