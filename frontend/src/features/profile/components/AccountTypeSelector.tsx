import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { UserRole } from "../types/profile";

interface Props {
  roles: UserRole[];
  busy: boolean;
  onSave: (roles: UserRole[], contentPolicyConfirmed?: boolean) => Promise<boolean>;
}

const CREATOR_POLICY_TEXT =
  "I confirm that I will not upload sexually explicit content or nudity.";

export function AccountTypeSelector({ roles, busy, onSave }: Props) {
  const [creatorConfirmationOpen, setCreatorConfirmationOpen] = useState(false);
  const [contentPolicyConfirmed, setContentPolicyConfirmed] = useState(false);

  useEffect(() => {
    if (!creatorConfirmationOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        setCreatorConfirmationOpen(false);
        setContentPolicyConfirmed(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, creatorConfirmationOpen]);

  const selectRole = (role: UserRole) => {
    if (roles.length === 1 && roles[0] === role) return;
    if (role === "creator" && !roles.includes("creator")) {
      setContentPolicyConfirmed(false);
      setCreatorConfirmationOpen(true);
      return;
    }
    void onSave([role]);
  };

  const confirmCreatorRole = async () => {
    if (!contentPolicyConfirmed || busy) return;
    const saved = await onSave(["creator"], true);
    if (saved) setCreatorConfirmationOpen(false);
  };

  const closeCreatorConfirmation = () => {
    if (busy) return;
    setCreatorConfirmationOpen(false);
    setContentPolicyConfirmed(false);
  };

  return (
    <>
      <section className="profile-card account-type-card" aria-labelledby="account-type-title">
        <div>
          <h2 id="account-type-title">Account type</h2>
          <p className="profile-section-copy">Choose how you want to use the platform. You can update your account type at any time.</p>
        </div>
        <div className="role-options" role="radiogroup" aria-labelledby="account-type-title">
          {(["fan", "creator"] as const)
            .filter((role) => role !== "fan" || !roles.includes("creator"))
            .map((role) => (
              <label className="role-option" key={role}>
                <input
                  type="radio"
                  name="account-type"
                  value={role}
                  checked={roles.includes(role)}
                  disabled={busy}
                  onChange={() => selectRole(role)}
                />
                <span>
                  <strong>{role === "fan" ? "Fan" : "Creator"}</strong>
                  <small>{role === "fan"
                    ? "Follow creators, discover content, and interact with posts."
                    : "Create and publish content and build an audience."}</small>
                </span>
              </label>
            ))}
        </div>
      </section>
      {creatorConfirmationOpen && (
        <div
          className="profile-modal-backdrop"
          role="presentation"
          onMouseDown={closeCreatorConfirmation}
        >
          <section
            className="profile-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="creator-confirmation-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="profile-modal-header">
              <h2 id="creator-confirmation-title">Become a Creator?</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Close confirmation"
                onClick={closeCreatorConfirmation}
                disabled={busy}
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <div className="profile-edit-form">
              <label className="copyright-confirmation">
                <input
                  type="checkbox"
                  checked={contentPolicyConfirmed}
                  onChange={(event) => setContentPolicyConfirmed(event.target.checked)}
                  disabled={busy}
                  required
                />
                <span>{CREATOR_POLICY_TEXT}</span>
              </label>
              <div className="profile-modal-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={closeCreatorConfirmation}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => void confirmCreatorRole()}
                  disabled={busy || !contentPolicyConfirmed}
                >
                  {busy ? "Saving…" : "Confirm & Become a Creator"}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
