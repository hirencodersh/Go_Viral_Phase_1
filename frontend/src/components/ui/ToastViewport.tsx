import { useEffect, useRef, useState } from "react";
import { ERROR_TOAST_EVENT, SUCCESS_TOAST_EVENT } from "../../services/successToast";

interface Toast {
  id: number;
  message: string;
  variant: "success" | "error";
}

const TOAST_DURATION_MS = 4000;
const MAX_VISIBLE_TOASTS = 4;

export function ToastViewport() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, number>());

  useEffect(() => {
    const activeTimers = timers.current;
    const handleToast = (event: Event) => {
      if (!(event instanceof CustomEvent) || typeof event.detail !== "string") {
        return;
      }

      const message = event.detail.trim();
      if (!message) {
        return;
      }

      const id = nextId.current + 1;
      nextId.current = id;
      const variant: Toast["variant"] = event.type === ERROR_TOAST_EVENT ? "error" : "success";
      setToasts((current) =>
        [...current, { id, message, variant }].slice(-MAX_VISIBLE_TOASTS)
      );

      const timer = window.setTimeout(() => {
        setToasts((current) => current.filter((toast) => toast.id !== id));
        activeTimers.delete(id);
      }, TOAST_DURATION_MS);
      activeTimers.set(id, timer);
    };

    window.addEventListener(SUCCESS_TOAST_EVENT, handleToast);
    window.addEventListener(ERROR_TOAST_EVENT, handleToast);
    return () => {
      window.removeEventListener(SUCCESS_TOAST_EVENT, handleToast);
      window.removeEventListener(ERROR_TOAST_EVENT, handleToast);
      activeTimers.forEach((timer) => window.clearTimeout(timer));
      activeTimers.clear();
    };
  }, []);

  const dismissToast = (id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  };

  return (
    <div className="toast-viewport" aria-live="polite" aria-relevant="additions">
      {toasts.map((toast) => (
        <div className={`app-toast app-toast-${toast.variant}`} key={toast.id} role={toast.variant === "error" ? "alert" : "status"}>
          <span>{toast.message}</span>
          <button
            className="toast-dismiss"
            type="button"
            aria-label="Dismiss notification"
            onClick={() => dismissToast(toast.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
