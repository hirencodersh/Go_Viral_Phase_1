import { useState } from "react";
import { LogOut } from "lucide-react";
import { Link } from "react-router-dom";
import type { AuthUser } from "../auth/auth.api";
import { SearchBar } from "../search/SearchBar";

interface Props {
  user: AuthUser | null;
  onLogout: () => void;
  logoutBusy?: boolean;
}

export function MainHeader({ user, onLogout, logoutBusy = false }: Props) {
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);

  return (
    <header className="dashboard-header">
      <Link
        className="brand"
        to="/dashboard"
        aria-label="Socially home"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      >
        <span className="brand-symbol">s</span>
        <span>socially</span>
      </Link>
      <SearchBar />
      <div className="header-account-actions">
        <Link className="header-account-link" to="/profile">
          {user?.profilePhoto && failedAvatar !== user.profilePhoto ? (
            <img
              className="header-account-avatar"
              src={user.profilePhoto}
              alt=""
              onError={() => setFailedAvatar(user.profilePhoto || null)}
            />
          ) : (
            <span className="header-account-avatar header-account-initial" aria-hidden="true">
              {user?.fullName ? user.fullName.charAt(0).toUpperCase() : "?"}
            </span>
          )}
          <strong className="header-account-name">{user?.fullName}</strong>
        </Link>
        <button
          className="icon-button logout-button"
          onClick={onLogout}
          type="button"
          aria-label="Log out"
          title="Log out"
          disabled={logoutBusy}
        >
          <LogOut aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
