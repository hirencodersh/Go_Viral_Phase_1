import { Compass, Grid2X2, Heart, SquarePlus, UserRound } from "lucide-react";
import { Link } from "react-router-dom";

type ActivePage = "home" | "explore" | "profile";

interface Props {
  activePage: ActivePage;
  canCreatePosts?: boolean;
  onCreatePost?: () => void;
  showActivity?: boolean;
}

export function MainSidebar({
  activePage,
  canCreatePosts = false,
  onCreatePost,
  showActivity = true,
}: Props) {
  return (
    <aside className="dashboard-sidebar">
      <nav aria-label="Main navigation">
        <Link
          className={`nav-item${activePage === "home" ? " nav-item-active" : ""}`}
          to="/dashboard"
          aria-current={activePage === "home" ? "page" : undefined}
        >
          <Grid2X2 aria-hidden="true" />
          <span>Home</span>
        </Link>
        <Link
          className={`nav-item${activePage === "explore" ? " nav-item-active" : ""}`}
          to="/explore"
          aria-current={activePage === "explore" ? "page" : undefined}
        >
          <Compass aria-hidden="true" />
          <span>Explore</span>
        </Link>
        <Link
          className={`nav-item${activePage === "profile" ? " nav-item-active" : ""}`}
          to="/profile"
          aria-current={activePage === "profile" ? "page" : undefined}
        >
          <UserRound aria-hidden="true" />
          <span>Profile</span>
        </Link>
        {canCreatePosts && onCreatePost && (
          <button className="nav-item" type="button" onClick={onCreatePost}>
            <SquarePlus aria-hidden="true" />
            <span>Create post</span>
          </button>
        )}
        {showActivity && (
          <button className="nav-item" type="button" disabled title="Coming soon">
            <Heart aria-hidden="true" />
            <span>Activity</span>
          </button>
        )}
      </nav>
    </aside>
  );
}
