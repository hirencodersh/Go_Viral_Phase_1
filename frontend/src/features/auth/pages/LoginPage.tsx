import axios from "axios";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router-dom";
import TextInput from "../../../components/ui/TextInput";
import { AuthLayout } from "../../../layouts/AuthLayout";
import { getApiErrorMessage } from "../auth.api";
import { isAgeRestrictedError } from "../age";
import { useAuth } from "../hooks/useAuth";
import { loginSchema, type LoginFormValues } from "../auth.schemas";

export function LoginPage() {
  const { login, initializationError, tabId } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const navigationState = location.state as {
    email?: string;
    emailVerified?: boolean;
    from?: { pathname?: string; search?: string; hash?: string };
  } | null;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    trigger,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: navigationState?.email ?? "", password: "", rememberMe: false },
  });
  const identifierField = register("identifier");

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      await login({ ...values, tabId });
      const returnTo = navigationState?.from;
      const destination =
        returnTo?.pathname?.startsWith("/") && returnTo.pathname !== "/login"
          ? {
              pathname: returnTo.pathname,
              search: returnTo.search ?? "",
              hash: returnTo.hash ?? "",
            }
          : "/dashboard";
      navigate(destination, {
        replace: true,
        ...(destination === "/dashboard" ? { state: { showWelcome: true } } : {}),
      });
    } catch (error) {
      if (isAgeRestrictedError(error)) {
        navigate("/dashboard/age-restricted", { replace: true });
        return;
      }
      if (
        axios.isAxiosError(error) &&
        error.response?.status === 403 &&
        error.response.data?.message === "Email verification required. Verify your email before signing in."
      ) {
        const email = error.response.data?.data?.email;
        if (typeof email === "string") {
          navigate("/verify-email", { replace: true, state: { email } });
          return;
        }
        if (values.identifier.includes("@")) {
          navigate("/verify-email", { replace: true, state: { email: values.identifier } });
          return;
        }
        setSubmitError("Email verification is required. Please sign in with your email address to continue.");
        return;
      }
      setSubmitError(getApiErrorMessage(error));
    }
  });

  return (
    <AuthLayout>
      <div className="auth-card">
        <span className="eyebrow">Welcome back</span>
        <h2>Sign in to your account</h2>
        <p className="auth-subtitle">
          Pick up right where you left off.
        </p>

        {initializationError && (
          <div className="form-alert form-alert-warning" role="status">
            Your saved session couldn’t be checked. You can still sign in.
          </div>
        )}
        {navigationState?.emailVerified && (
          <div className="form-alert form-alert-warning" role="status">
            Your email is verified. Sign in to continue.
          </div>
        )}
        {submitError && (
          <div className="form-alert" role="alert">
            {submitError}
          </div>
        )}

        <form className="auth-form" onSubmit={onSubmit} noValidate>
          <TextInput
            label="Username or Email address"
            type="text"
            autoComplete="username"
            placeholder="Username or Email address"
            maxLength={254}
            {...identifierField}
            onBlur={(event) => {
              void identifierField.onBlur(event);
              void trigger("identifier");
            }}
            error={errors.identifier?.message}
          />
          <TextInput
            label="Password"
            type="password"
            autoComplete="current-password"
            placeholder="8 to 20 characters"
            minLength={8}
            maxLength={20}
            showPasswordToggle
            {...register("password")}
            error={errors.password?.message}
          />
          <div className="form-options">
            <label className="check-label">
              <input type="checkbox" {...register("rememberMe")} />
              <span>Remember me</span>
            </label>
            <Link className="text-link" to="/forgot-password">
              Forgot password?
            </Link>
          </div>
          <button
            className="button button-primary button-full"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="auth-switch">
          New to Socially? <Link to="/register">Create an account</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
