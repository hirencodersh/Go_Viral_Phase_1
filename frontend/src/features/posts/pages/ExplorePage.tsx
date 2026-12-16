import axios from "axios";
import { useEffect, useState } from "react";
import { Compass } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { getApiErrorMessage } from "../../auth/auth.api";
import { useAuth } from "../../auth/hooks/useAuth";
import { PostCard } from "../components/PostCard";
import { subscribePostUpdated } from "../postEvents";
import { postsApi, type Post } from "../posts.api";
import { CreatePostModal } from "../components/CreatePostModal";
import { MainHeader } from "../../dashboard/MainHeader";
import { MainSidebar } from "../../dashboard/MainSidebar";

export function ExplorePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const canCreatePosts = user?.roles.includes("creator") ?? false;
  const [posts, setPosts] = useState<Post[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [createPostOpen, setCreatePostOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    postsApi
      .getExploreFeed(undefined, controller.signal)
      .then((page) => {
        if (active) {
          setPosts(page.posts.filter((post) => post.author.id !== user?.id));
          setNextCursor(page.nextCursor);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (active && !axios.isCancel(caught)) {
          setError(getApiErrorMessage(caught));
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [retryCount, user?.id]);

  useEffect(() => {
    return subscribePostUpdated((updatedPost) => {
      setPosts((current) =>
        current.map((post) => (post.id === updatedPost.id ? updatedPost : post))
      );
    });
  }, []);

  const loadMore = async () => {
    if (!nextCursor || isLoadingMore) return;

    setError(null);
    setIsLoadingMore(true);
    try {
      const page = await postsApi.getExploreFeed(nextCursor);
      setPosts((current) => {
        const postsById = new Map(
          [...current, ...page.posts.filter((post) => post.author.id !== user?.id)]
            .map((post) => [post.id, post])
        );
        return [...postsById.values()].sort(
          (left, right) =>
            new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
        );
      });
      setNextCursor(page.nextCursor);
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleLogout = async () => {
    setLogoutError(null);
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (caught) {
      setLogoutError(getApiErrorMessage(caught));
    }
  };

  const retryFeed = () => {
    setPosts([]);
    setNextCursor(null);
    setIsLoading(true);
    setError(null);
    setRetryCount((count) => count + 1);
  };

  const handlePostUpdated = (updatedPost: Post) => {
    setPosts((current) =>
      current.map((post) => post.id === updatedPost.id ? updatedPost : post)
    );
  };

  const handlePostDeleted = (postId: string) => {
    setPosts((current) => current.filter((post) => post.id !== postId));
  };

  const handlePostCreated = () => {
    // Explore is for discovering other users' posts. Keep the upload available
    // on Home and Profile, but don't add it to this feed.
    setError(null);
    setCreatePostOpen(false);
  };

  return (
    <div className="dashboard-shell">
      <MainHeader user={user} onLogout={handleLogout} />

      <div className="dashboard-layout">
        <MainSidebar
          activePage="explore"
          canCreatePosts={canCreatePosts}
          onCreatePost={() => setCreatePostOpen(true)}
        />

        <main className="dashboard-main">
          <section className="welcome-panel explore-welcome">
            <div>
              <span className="eyebrow">Discover something new</span>
              <h1>Explore</h1>
              <p>Photos and videos shared by the Socially community.</p>
            </div>
            <Compass className="welcome-decoration" aria-hidden="true" />
          </section>

          {logoutError && (
            <div className="form-alert" role="alert">
              {logoutError}
            </div>
          )}

          <section className="posts-section" aria-labelledby="explore-posts-title">
            <div className="section-heading posts-heading">
              <div>
                <span className="eyebrow">All creators and fans</span>
                <h2 id="explore-posts-title">Community posts</h2>
              </div>
            </div>

            {isLoading && (
              <p className="posts-status" role="status">
                Loading community posts…
              </p>
            )}

            {error && (
              <div className="posts-load-error" role="alert">
                <span>{error}</span>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={nextCursor ? loadMore : retryFeed}
                  disabled={isLoadingMore}
                >
                  Try again
                </button>
              </div>
            )}

            {!isLoading && !error && posts.length === 0 && (
              <div className="empty-feed">
                <span className="empty-feed-icon">
                  <Compass aria-hidden="true" />
                </span>
                <h3>No posts yet</h3>
                <p>When people share photos or videos, you’ll find them here.</p>
                <Link className="button button-secondary" to="/dashboard">
                  Go to home
                </Link>
              </div>
            )}

            {posts.length > 0 && (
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

            {nextCursor && !isLoading && (
              <button
                className="button button-secondary explore-load-more"
                type="button"
                onClick={loadMore}
                disabled={isLoadingMore}
              >
                {isLoadingMore ? "Loading…" : "Load more posts"}
              </button>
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
