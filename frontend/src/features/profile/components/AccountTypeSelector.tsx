import type { UserRole } from "../types/profile";

interface Props {
  roles: UserRole[];
  busy: boolean;
  onSave: (roles: UserRole[]) => Promise<void>;
}

export function AccountTypeSelector({ roles, busy, onSave }: Props) {
  const toggleRole = (role: UserRole) => {
    const selected = roles.includes(role)
      ? roles.filter((item) => item !== role)
      : [...roles, role];
    if (selected.length === 0) return;
    void onSave(selected);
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
                type="checkbox"
                name="account-type"
                value={role}
                checked={roles.includes(role)}
                disabled={busy}
                onChange={() => toggleRole(role)}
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
