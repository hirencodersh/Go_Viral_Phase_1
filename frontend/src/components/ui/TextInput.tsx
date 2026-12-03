import { useId, useState, type InputHTMLAttributes } from "react";
import { FiEye, FiEyeOff } from "react-icons/fi";

interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  showPasswordToggle?: boolean;
}

export default function TextInput({
  label,
  error,
  id,
  showPasswordToggle = false,
  ...inputProps
}: TextInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const [passwordVisible, setPasswordVisible] = useState(false);
  const inputType =
    showPasswordToggle && inputProps.type === "password"
      ? passwordVisible
        ? "text"
        : "password"
      : inputProps.type;
  const input = (
    <input
      {...inputProps}
      id={inputId}
      type={inputType}
      className={`field-control${error ? " field-control-error" : ""}`}
      aria-invalid={Boolean(error)}
      aria-describedby={error ? errorId : undefined}
    />
  );

  return (
    <div className="field-group">
      <label className="field-label" htmlFor={inputId}>
        {label}
      </label>
      {showPasswordToggle && inputProps.type === "password" ? (
        <div className="password-input-wrapper">
          {input}
          <button
            className="password-visibility-toggle"
            type="button"
            aria-label={passwordVisible ? "Hide password" : "Show password"}
            aria-pressed={passwordVisible}
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            {passwordVisible ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
          </button>
        </div>
      ) : (
        input
      )}
      {error && (
        <span className="field-error" id={errorId} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
