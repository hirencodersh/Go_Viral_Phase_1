import axios from "axios";
import { useEffect, useState } from "react";
import {
  Heart,
  SquarePlus,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { getApiErrorMessage } from "../auth/auth.api";
import { useAuth } from "../auth/hooks/useAuth";
import { CreatePostModal } from "../posts/components/CreatePostModal";
import { PostCard } from "../posts/components/PostCard";
import { subscribePostUpdated } from "../posts/postEvents";
import { postsApi, type Post } from "../posts/posts.api";
import { MainHeader } from "./MainHeader";
import { MainSidebar } from "./MainSidebar";

const stories = [
  { initials: "AM", name: "Amara", tone: "rose" },
  { initials: "JL", name: "Jordan", tone: "peach" },
  { initials: "SK", name: "Suki", tone: "lavender" },
  { initials: "RB", name: "Riley", tone: "mint" },
];

export function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const canCreatePosts = user?.roles.includes("creator") ?? false;
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [postsError, setPostsError] = useState<string | null>(null);
  const [feedRetry, setFeedRetry] = useState(0);
  const [createPostOpen, setCreatePostOpen] = useState(false);
  const showWelcome =
    (location.state as { showWelcome?: boolean } | null)?.showWelcome === true;

  useEffect(() => {
    if (!showWelcome) return;
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, navigate, showWelcome]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    postsApi
      .getFeed(controller.signal)
      .then((feed) => {
        if (active) {
          setPosts(feed);
          setPostsError(null);
        }
      })
      .catch((error: unknown) => {
        if (active && !axios.isCancel(error)) {
          setPostsError(getApiErrorMessage(error));
        }
      })
      .finally(() => {
        if (active) setPostsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [feedRetry]);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribePostUpdated((updatedPost) => {
      setPosts((current) =>
        current.map((post) => (post.id === updatedPost.id ? updatedPost : post))
      );
      void postsApi
        .getFeed()
        .then((feed) => {
          if (active) setPosts(feed);
        })
        .catch(() => undefined);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleLogout = async () => {
    setLogoutError(null);
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      setLogoutError(getApiErrorMessage(error));
    }
  };

  const handlePostCreated = (post: Post) => {
    setPosts((current) => [post, ...current.filter((item) => item.id !== post.id)]);
    setPostsError(null);
  };

  const handlePostUpdated = (updatedPost: Post) => {
    setPosts((current) =>
      current.map((post) => post.id === updatedPost.id ? updatedPost : post)
    );
  };

  const handlePostDeleted = (postId: string) => {
    setPosts((current) => current.filter((post) => post.id !== postId));
  };

  return (
    <div className="dashboard-shell">
      <MainHeader user={user} onLogout={handleLogout} />

      <div className="dashboard-layout">
        <MainSidebar
          activePage="home"
          canCreatePosts={canCreatePosts}
          onCreatePost={() => setCreatePostOpen(true)}
          showActivity
        />

        <main className="dashboard-main">
          {showWelcome && <section className="welcome-panel">
            <div>
              <span className="eyebrow">Your space, your pace</span>
              <h1>Good to see you, {user?.fullName.split(" ")[0]}.</h1>
              <p>
                {canCreatePosts
                  ? "Share a photo or video with the Socially community."
                  : "Discover photos and videos from the Socially community."}
              </p>
              {canCreatePosts && (
                <button
                  className="button button-primary dashboard-create-button"
                  type="button"
                  onClick={() => setCreatePostOpen(true)}
                >
                  <SquarePlus aria-hidden="true" />
                  Create a post
                </button>
              )}
            </div>
            <span className="welcome-decoration" aria-hidden="true">
              ✳
            </span>
          </section>}

          {logoutError && (
            <div className="form-alert" role="alert">
              {logoutError}
            </div>
          )}

          <section className="stories-section" aria-labelledby="stories-title">
            <div className="section-heading">
              <div>
                <span className="eyebrow">A few familiar faces</span>
                <h2 id="stories-title">Your circle</h2>
              </div>
              <span className="coming-soon">Stories coming soon</span>
            </div>
            <div className="story-list">
              {stories.map((story) => (
                <div className="story-person" key={story.name}>
                  <span className={`story-ring story-ring-${story.tone}`}>
                    <span>{story.initials}</span>
                  </span>
                  <span>{story.name}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="posts-section" aria-labelledby="posts-title">
            <div className="section-heading posts-heading">
              <div>
                <span className="eyebrow">From the community</span>
                <h2 id="posts-title">Latest posts</h2>
              </div>
            </div>
            {postsLoading && (
              <p className="posts-status" role="status">Loading posts…</p>
            )}
            {postsError && (
              <div className="posts-load-error" role="alert">
                <span>{postsError}</span>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => {
                    setPostsLoading(true);
                    setFeedRetry((current) => current + 1);
                  }}
                >
                  Try again
                </button>
              </div>
            )}
            {!postsLoading && !postsError && posts.length === 0 && (
              <div className="empty-feed">
                <span className="empty-feed-icon">
                  <Heart aria-hidden="true" />
                </span>
                <h3>Your feed is ready</h3>
                <p>
                  {canCreatePosts
                    ? "Be the first to share a photo or video with the community."
                    : "Check back soon for posts from creators."}
                </p>
                {canCreatePosts && (
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => setCreatePostOpen(true)}
                  >
                    Create your first post
                  </button>
                )}
              </div>
            )}
            {!postsLoading && posts.length > 0 && (
              <div className="posts-list">
                {posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    onUpdated={handlePostUpdated}
                    onDeleted={handlePostDeleted}
                  />
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
      {canCreatePosts && createPostOpen && (
        <CreatePostModal
          onClose={() => setCreatePostOpen(false)}
          onCreated={handlePostCreated}
        />
      )}
    </div>
  );
}
