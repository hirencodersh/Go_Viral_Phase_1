import axios from "axios";
import { dispatchSuccessToast } from "./successToast";

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

const getSuccessMessage = (method: string, url: string): string | null => {
  const path = url.split("?")[0];
  if (path === "/uploads/signature") return null;
  if (path === "/auth/login" || path === "/auth/logout") return null;
  if (path === "/auth/register") return "Check your email for a verification code.";
  if (path === "/auth/forgot-password") return "If that username or email is registered, password reset instructions are on the way.";
  if (path === "/auth/reset-password") return "Your password has been updated.";
  if (path === "/users/profile" && method === "PUT") return "Your profile has been updated.";
  if (path === "/users/roles" && method === "PATCH") return "Your account preferences have been saved.";
  if (path === "/users/profile/photo" && method === "POST") return "Your profile photo has been updated.";
  if (/^\/users\/[^/]+\/follow$/.test(path)) {
    return method === "POST" ? "You’re following this creator." : "You’ve unfollowed this creator.";
  }
  if (/^\/posts\/[^/]+\/like$/.test(path)) {
    return method === "PUT" ? "You gave this post some heat." : "Your reaction was removed.";
  }
  if (path === "/posts" && method === "POST") return "Your post has been uploaded successfully.";
  if (/^\/posts\/[^/]+$/.test(path) && method === "PATCH") return "Your post has been updated.";
  if (/^\/posts\/[^/]+$/.test(path) && method === "DELETE") return "Your post has been deleted.";
  return null;
};

apiClient.interceptors.response.use((response) => {
  const method = response.config.method?.toUpperCase();
  const url = response.config.url;
  if (method && url && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const message = getSuccessMessage(method, url);
    if (message) dispatchSuccessToast(message);
  }
  return response;
});
