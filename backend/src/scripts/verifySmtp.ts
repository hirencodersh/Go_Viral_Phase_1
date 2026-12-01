import {
  emailService,
  getEmailServiceErrorCode,
} from "../services/email.service";

const parseRecipient = (): string | undefined => {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    return undefined;
  }

  if (
    args.length === 2 &&
    args[0] === "--to" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args[1])
  ) {
    return args[1];
  }

  throw new Error("Usage: npm run email:verify [-- --to recipient@example.com]");
};

const verifyEmailProvider = async (): Promise<void> => {
  try {
    const recipient = parseRecipient();
    await emailService.verifyEmailConnection();
    if (!recipient) {
      console.log(
        "Email provider connection verified; no email was sent. Use --to <recipient> to test delivery."
      );
      return;
    }

    await emailService.sendEmail({
      to: recipient,
      subject: "Socially email delivery test",
      text: "This is a test message confirming that Socially can send email.",
      html: "<p>This is a test message confirming that Socially can send email.</p>",
    });
    console.log("Test email was accepted by the configured provider.");
  } catch (error) {
    console.error(
      "Email provider verification or test delivery failed:",
      error instanceof Error && error.message.startsWith("Usage:")
        ? error.message
        : getEmailServiceErrorCode(error)
    );
    process.exitCode = 1;
  }
};

void verifyEmailProvider();
