export const SUCCESS_TOAST_EVENT = "socially:success-toast";
export const ERROR_TOAST_EVENT = "socially:error-toast";

export const dispatchSuccessToast = (message: string): void => {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<string>(SUCCESS_TOAST_EVENT, { detail: message })
  );
};

export const dispatchErrorToast = (message: string): void => {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<string>(ERROR_TOAST_EVENT, { detail: message })
  );
};
