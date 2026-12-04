import type { UserRole } from "../types/profile";

interface Props {
  roles: UserRole[];
  busy: boolean;
  onSave: (roles: UserRole[]) => Promise<void>;
}

export function AccountTypeSelector({ roles, busy, onSave }: Props) {
  const selectRole = (role: UserRole) => {
    if (roles.length === 1 && roles[0] === role) return;
    void onSave([role]);
  };

  return (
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
  );
}
