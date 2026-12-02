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
    delete process.env.RESEND_API_KEY;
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

  it("verifies Resend through its HTTPS API", async () => {
    process.env.RESEND_API_KEY = "re_test_api_key";

    await emailService.verifyEmailConnection();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.resend.com/domains",
      expect.objectContaining({
        headers: { Authorization: "Bearer re_test_api_key" },
      })
    );
    expect(createTransportMock).not.toHaveBeenCalled();
  });

  it("sends Resend email through its HTTPS API", async () => {
    process.env.RESEND_API_KEY = "re_test_api_key";
    const message = {
      to: "person@example.test",
      subject: "Test",
      text: "Plain text",
      html: "<p>HTML</p>",
    };

    await emailService.sendEmail(message);

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer re_test_api_key",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...message,
          from: "Socially <sender@example.test>",
        }),
      })
    );
    expect(createTransportMock).not.toHaveBeenCalled();
  });

  it("reports Resend verification failures without logging the API key", async () => {
    process.env.RESEND_API_KEY = "re_test_invalid_key";
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(emailService.verifyEmailConnection()).rejects.toMatchObject({
      code: "RESEND_VERIFY_FAILED",
    });

    expect(errorLog).toHaveBeenCalledWith(
      "Resend API connection verification failed (HTTP 401)."
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("re_test_invalid_key");
    errorLog.mockRestore();
  });

  it("reports Resend send failures without logging the API key", async () => {
    process.env.RESEND_API_KEY = "re_test_send_failure";
    fetchMock.mockResolvedValue(new Response(null, { status: 403 }));
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      emailService.sendEmail({
        to: "person@example.test",
        subject: "Test",
        text: "Plain text",
        html: "<p>HTML</p>",
      })
    ).rejects.toMatchObject({ code: "RESEND_SEND_FAILED" });

    expect(errorLog).toHaveBeenCalledWith(
      "Resend email delivery failed (HTTP 403)."
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("re_test_send_failure");
    errorLog.mockRestore();
  });

  it("logs a sanitized Resend rejection reason", async () => {
    process.env.RESEND_API_KEY = "re_test_send_failure";
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          message:
            "Domain example.test is not verified for person@example.test; key re_test_send_failure",
        }),
        { status: 403 }
      )
    );
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      emailService.sendEmail({
        to: "person@example.test",
        subject: "Test",
        text: "Plain text",
        html: "<p>HTML</p>",
      })
    ).rejects.toMatchObject({ code: "RESEND_SEND_FAILED" });

    expect(errorLog).toHaveBeenCalledWith(
      "Resend email delivery failed (HTTP 403, provider=Domain example.test is not verified for [address]; key [redacted])."
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("person@example.test");
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("re_test_send_failure");
    errorLog.mockRestore();
  });

  it("requires a configured sender address when using Resend", async () => {
    process.env.RESEND_API_KEY = "re_test_api_key";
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
