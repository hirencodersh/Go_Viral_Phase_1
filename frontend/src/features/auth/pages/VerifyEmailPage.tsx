import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router-dom";
import TextInput from "../../../components/ui/TextInput";
import { AuthLayout } from "../../../layouts/AuthLayout";
import { authApi, getApiErrorMessage } from "../auth.api";
import { verifyEmailSchema, type VerifyEmailFormValues } from "../auth.schemas";
import "./VerifyEmailPage.css";

const OTP_LENGTH = 6;

export function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const locationState = location.state as { email?: string } | null;
  const initialEmail = locationState?.email ?? "";
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [cooldown, setCooldown] = useState(0);
  const digitRefs = useRef<Array<HTMLInputElement | null>>([]);
  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<VerifyEmailFormValues>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: { email: initialEmail, otp: "" },
  });

  useEffect(() => {
    if (cooldown < 1) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const updateOtp = (nextDigits: string[]) => {
    setDigits(nextDigits);
    setValue("otp", nextDigits.join(""), {
      shouldDirty: true,
      shouldValidate: nextDigits.every(Boolean),
    });
  };

  const handleDigitChange = (index: number, rawValue: string) => {
    const entered = rawValue.replace(/\D/g, "");
    const nextDigits = [...digits];
    if (entered.length > 1) {
      entered.slice(0, OTP_LENGTH - index).split("").forEach((digit, offset) => {
        nextDigits[index + offset] = digit;
      });
    } else {
      nextDigits[index] = entered;
    }
    updateOtp(nextDigits);
    setSubmitError(null);
    setNotice(null);
    if (entered && index < OTP_LENGTH - 1) {
      digitRefs.current[Math.min(index + entered.length, OTP_LENGTH - 1)]?.focus();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>, index: number) => {
    const pastedDigits = event.clipboardData.getData("text").replace(/\D/g, "");
    if (!pastedDigits) return;
    event.preventDefault();
    const nextDigits = [...digits];
    pastedDigits.slice(0, OTP_LENGTH - index).split("").forEach((digit, offset) => {
      nextDigits[index + offset] = digit;
    });
    updateOtp(nextDigits);
    setSubmitError(null);
    setNotice(null);
    digitRefs.current[Math.min(index + pastedDigits.length, OTP_LENGTH - 1)]?.focus();
  };

  const handleDigitKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      digitRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      digitRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      event.preventDefault();
      digitRefs.current[index + 1]?.focus();
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    setNotice(null);
    try {
      await authApi.verifyEmail(values);
      navigate("/login", {
        replace: true,
        state: { emailVerified: true, email: values.email },
      });
    } catch (error) {
      setSubmitError(getApiErrorMessage(error));
    }
  });

  const resend = async () => {
    const email = getValues("email").trim().toLowerCase();
    setSubmitError(null);
    setNotice(null);
    try {
      await authApi.resendEmailOtp(email);
      setNotice("If this email has a pending verification, the resend request was accepted.");
      setCooldown(60);
    } catch (error) {
      setSubmitError(getApiErrorMessage(error));
      if (typeof error === "object" && error !== null && "response" in error) {
        const response = error.response;
        if (typeof response === "object" && response !== null && "status" in response && response.status === 429) {
          setCooldown(60);
        }
      }
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card email-otp-card">
        <span className="eyebrow">Account security</span>
        <h2>Verify your email</h2>
        <p className="auth-subtitle">
          Enter the six-digit code we sent to your email address. The code expires after 10 minutes.
        </p>

        {submitError && <div className="form-alert" role="alert">{submitError}</div>}
        {notice && <div className="form-alert form-alert-success" role="status">{notice}</div>}

        <form className="auth-form email-otp-form" onSubmit={onSubmit} noValidate>
          <TextInput
            label="Email address"
            type="email"
            autoComplete="email"
            maxLength={254}
            {...register("email")}
            error={errors.email?.message}
          />
          <input type="hidden" {...register("otp")} />

          <div className="email-otp-code-field">
            <span className="field-label">Six-digit code</span>
            <div className="email-otp-digits" role="group" aria-label="Six-digit verification code">
              {digits.map((digit, index) => (
                <input
                  key={index}
                  ref={(element) => { digitRefs.current[index] = element; }}
                  className={errors.otp ? "email-otp-digit email-otp-digit-error" : "email-otp-digit"}
                  type="text"
                  inputMode="numeric"
                  autoComplete={index === 0 ? "one-time-code" : "off"}
                  aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
                  aria-invalid={Boolean(errors.otp)}
                  maxLength={index === 0 ? OTP_LENGTH : 1}
                  value={digit}
                  onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) => handleDigitChange(index, event.target.value)}
                  onPaste={(event) => handlePaste(event, index)}
                  onKeyDown={(event) => handleDigitKeyDown(event, index)}
                />
              ))}
            </div>
            {errors.otp?.message && <span className="field-error email-otp-code-error" role="alert">{errors.otp.message}</span>}
          </div>

          <div className="email-otp-resend">
            <span>Didn’t receive the code?</span>{" "}
            <button type="button" disabled={cooldown > 0} onClick={() => void resend()}>
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
            </button>
          </div>

          <button className="button button-primary button-full" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Verifying…" : "Verify email"}
          </button>
          <button className="button button-secondary button-full email-otp-cancel" type="button" onClick={() => navigate("/register")}>
            Cancel
          </button>
        </form>

        <p className="auth-switch">
          Having difficulties with OTP? <Link to="/register">Get help</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
