import { useState } from "react";
import type { UserRole } from "../types/profile";

interface Props {
  roles: UserRole[];
  busy: boolean;
  onSave: (roles: UserRole[]) => Promise<void>;
}

export function AccountTypeSelector({ roles, busy, onSave }: Props) {
  const [creatorConfirmationOpen, setCreatorConfirmationOpen] = useState(false);
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(false);

  const selectRole = (role: UserRole) => {
    if (roles.length === 1 && roles[0] === role) return;
    if (role === "creator" && !roles.includes("creator")) {
      setCopyrightConfirmed(false);
      setCreatorConfirmationOpen(true);
      return;
    }
    void onSave([role]);
  };

  const confirmCreatorRole = async () => {
    await onSave(["creator"]);
    setCreatorConfirmationOpen(false);
  };

  const closeCreatorConfirmation = () => {
    if (busy) return;
    setCreatorConfirmationOpen(false);
    setCopyrightConfirmed(false);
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
                ×
              </button>
            </div>
            <div className="profile-edit-form">
              <label className="copyright-confirmation">
                <input
                  type="checkbox"
                  checked={copyrightConfirmed}
                  onChange={(event) => setCopyrightConfirmed(event.target.checked)}
                  disabled={busy}
                />
                <span>I own all rights to the audio, visuals and content in this upload.</span>
              </label>
              <div className="create-post-content-notice" role="note">
                No sexually explicit content or nudity.
              </div>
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
                  disabled={busy || !copyrightConfirmed}
                >
                  {busy ? "Saving…" : "Confirm and become a Creator"}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
