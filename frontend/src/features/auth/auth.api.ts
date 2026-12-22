import axios from "axios";
import { apiClient } from "../../services/apiClient";
import type {
  ForgotPasswordFormValues,
  LoginFormValues,
  RegisterFormValues,
  ResetPasswordFormValues,
} from "./auth.schemas";

export interface AuthUser {
  id: string;
  _id?: string;
  fullName: string;
  username: string;
  email: string;
  profilePhoto?: string;
  bio?: string;
  roles: ("fan" | "creator")[];
}

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

interface AuthData {
  user: AuthUser;
}

interface ApiError {
  message?: string;
}

export const authApi = {
  async register(input: RegisterFormValues): Promise<void> {
    await apiClient.post("/auth/register", input);
  },

  async verifyEmail(input: { email: string; otp: string }): Promise<void> {
    await apiClient.post("/auth/verify-email", input);
  },

  async resendEmailOtp(email: string): Promise<void> {
    await apiClient.post("/auth/resend-email-otp", { email });
  },

  async login(input: LoginFormValues): Promise<AuthUser> {
    const response = await apiClient.post<ApiEnvelope<AuthData>>(
      "/auth/login",
      input
    );
    return response.data.data.user;
  },

  async requestPasswordReset(input: ForgotPasswordFormValues): Promise<void> {
    await apiClient.post("/auth/forgot-password", input);
  },

  async resetPassword(input: ResetPasswordFormValues): Promise<void> {
    await apiClient.post("/auth/reset-password", input);
  },

  async me(signal?: AbortSignal): Promise<AuthUser> {
    const response = await apiClient.get<ApiEnvelope<AuthData>>("/auth/me", {
      signal,
    });
    return response.data.data.user;
  },

  async logout(): Promise<void> {
    await apiClient.post("/auth/logout");
  },

  async sessionStatus(): Promise<{
    authenticated: boolean;
    sessionValid: boolean;
    sessionId: string | null;
    userId: string | undefined;
  }> {
    const response = await apiClient.get("/auth/session-status");
    return response.data.data;
  },
};

export const getApiErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError<ApiEnvelope<unknown> & ApiError>(error)) {
    if (error.response?.data.message) {
      return error.response.data.message;
    }
    if (!error.response) {
      return "Unable to reach the server. Check your connection and try again.";
    }
    return "Unable to complete your request.";
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unable to complete your request.";
};

export const isUnauthorizedError = (error: unknown): boolean =>
  axios.isAxiosError(error) && error.response?.status === 401;
