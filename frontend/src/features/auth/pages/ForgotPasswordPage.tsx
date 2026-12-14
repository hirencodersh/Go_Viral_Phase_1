import axios from "axios";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import TextInput from "../../../components/ui/TextInput";
import { AuthLayout } from "../../../layouts/AuthLayout";
import { dispatchErrorToast } from "../../../services/successToast";
import { authApi, getApiErrorMessage } from "../auth.api";
import {
  forgotPasswordSchema,
  type ForgotPasswordFormValues,
} from "../auth.schemas";

export function ForgotPasswordPage() {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    trigger,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const emailField = register("email");

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      await authApi.requestPasswordReset(values);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 429) {
          setSubmitError("Too many reset requests. Please wait a little and try again.");
        } else if (error.response?.status === 404) {
          dispatchErrorToast("Account not found");
        } else if (!error.response) {
          setSubmitError(getApiErrorMessage(error));
        } else {
          setSubmitError(
            "We couldn’t send a reset email right now. Please try again later."
          );
        }
      } else {
        setSubmitError("We couldn’t process your request. Please try again later.");
      }
    }
  });

  return (
    <AuthLayout>
      <div className="auth-card">
        <span className="eyebrow">Account help</span>
        <h2>Forgot your password?</h2>
        <p className="auth-subtitle">
          Enter your email address and we’ll send you a link to reset your password.
        </p>
        {submitError && (
          <div className="form-alert" role="alert">
            {submitError}
          </div>
        )}
        <form className="auth-form" onSubmit={onSubmit} noValidate>
          <TextInput
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            maxLength={254}
            {...emailField}
            onBlur={(event) => {
              void emailField.onBlur(event);
              void trigger("email");
            }}
            error={errors.email?.message}
          />
          <button
            className="button button-primary button-full"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Sending…" : "Send reset link"}
          </button>
        </form>
        <p className="auth-switch">
          Remembered your password? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
