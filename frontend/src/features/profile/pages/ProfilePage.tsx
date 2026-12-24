import { useEffect, useLayoutEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Flame } from "lucide-react";
import { useAuth } from "../../auth/hooks/useAuth";
import { getApiErrorMessage } from "../../auth/auth.api";
import { profileService } from "../services/profileService";
import type {
  PublicUserProfile,
  UserProfile,
  UserRole,
} from "../types/profile";
import { ProfileCard } from "../components/ProfileCard";
import { EditProfileModal } from "../components/EditProfileModal";
import { AccountTypeSelector } from "../components/AccountTypeSelector";
import { FollowButton } from "../components/FollowButton";
import { FollowListModal } from "../components/FollowListModal";
import type { Post } from "../../posts/posts.api";
import { subscribePostUpdated } from "../../posts/postEvents";
import { PostDetailModal } from "../../posts/components/PostDetailModal";
import { PostMediaThumbnail } from "../../posts/components/PostMediaThumbnail";
import { PostFireButton } from "../../posts/components/PostFireButton";
import { PostTimestamp } from "../../posts/components/PostTimestamp";
import { CreatePostModal } from "../../posts/components/CreatePostModal";
import { MainHeader } from "../../dashboard/MainHeader";
import { MainSidebar } from "../../dashboard/MainSidebar";
import { formatCount } from "../../../utils/formatCount";

export function ProfilePage() {
  const { user, logout, updateUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { userId } = useParams<{ userId: string }>();
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  const previousPath = (location.state as { from?: unknown } | null)?.from;
  const previousProfilePath =
    typeof previousPath === "string" &&
    (previousPath === "/profile" || previousPath.startsWith("/profile/"))
      ? previousPath
      : null;
  const canCreatePosts = user?.roles.includes("creator") ?? false;
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [publicProfile, setPublicProfile] = useState<PublicUserProfile | null>(null);
  const [ownStats, setOwnStats] = useState<PublicUserProfile | null>(null);
  const [profilePosts, setProfilePosts] = useState<Post[]>([]);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [followList, setFollowList] = useState<"followers" | "following" | null>(null);
  const isOwnProfileRoute = !userId || userId === user?.id || userId === user?._id;
  const targetKey = isOwnProfileRoute ? "self" : userId ?? "self";
  const [resolvedKey, setResolvedKey] = useState<string | null>(null);
  const loading = resolvedKey !== targetKey;
  const [editOpen, setEditOpen] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [roleBusy, setRoleBusy] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [createPostOpen, setCreatePostOpen] = useState(false);
  const [profileRetry, setProfileRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setProfileLoadFailed(false);

    const request = !isOwnProfileRoute && userId
      ? Promise.all([
          profileService.getPublicProfile(userId),
          profileService.getUserPosts(userId),
        ]).then(([nextPublicProfile, posts]) => {
          if (!active) return;
          setProfile(null);
          setOwnStats(null);
          setError(null);
          setProfileLoadFailed(false);
          setPublicProfile(nextPublicProfile);
          setProfilePosts(posts);
        })
      : profileService.getProfile().then((currentProfile) => {
          if (!active) return;
          setPublicProfile(null);
          setError(null);
          setProfileLoadFailed(false);
          setProfile(currentProfile);
          updateUser({
            id: currentProfile._id,
            _id: currentProfile._id,
            fullName: currentProfile.fullName,
            username: currentProfile.username,
            email: currentProfile.email,
            profilePhoto: currentProfile.profilePhoto,
            bio: currentProfile.bio,
            roles: currentProfile.roles,
          });
          return Promise.all([
            profileService.getUserPosts(currentProfile._id),
            profileService.getPublicProfile(currentProfile._id),
          ]).then(([posts, stats]) => {
            if (!active) return;
            setOwnStats(stats);
            setProfilePosts(posts);
          });
        });

    request
      .catch((caught) => {
        if (!active) return;
        setProfileLoadFailed(true);
        setProfilePosts([]);
        setError(getApiErrorMessage(caught));
      })
      .finally(() => {
        if (active) setResolvedKey(targetKey);
      });

    return () => {
      active = false;
    };
  }, [isOwnProfileRoute, profileRetry, targetKey, updateUser, userId]);

  const activeProfileId = publicProfile?._id || profile?._id;
  useEffect(() => {
    if (!activeProfileId) return;
    let active = true;
    const unsubscribe = subscribePostUpdated((updatedPost) => {
      setProfilePosts((current) =>
        current.map((post) => (post.id === updatedPost.id ? updatedPost : post))
      );
      setSelectedPost((current) =>
        current && current.id === updatedPost.id ? updatedPost : current
      );
      void profileService
        .getUserPosts(activeProfileId)
        .then((posts) => {
          if (!active) return;
          setProfilePosts(posts);
          setSelectedPost((current) =>
            current ? posts.find((post) => post.id === current.id) ?? current : current
          );
        })
        .catch(() => undefined);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [activeProfileId]);

  const saveProfile = async (input: { fullName: string; username: string; bio: string }) => {
    setProfileBusy(true);
    setError(null);
    try {
      const updated = await profileService.updateProfile(input);
      setProfile(updated);
      updateUser({ fullName: updated.fullName, username: updated.username, bio: updated.bio, profilePhoto: updated.profilePhoto, roles: updated.roles });
      setEditOpen(false);
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    } finally {
      setProfileBusy(false);
    }
  };

  const saveRoles = async (roles: UserRole[], contentPolicyConfirmed = false): Promise<boolean> => {
    setRoleBusy(true);
    setError(null);
    try {
      const updated = await profileService.updateRoles(roles, contentPolicyConfirmed);
      setProfile(updated);
      updateUser({ roles: updated.roles });
      return true;
    } catch (caught) {
      setError(getApiErrorMessage(caught));
      return false;
    } finally {
      setRoleBusy(false);
    }
  };

  const handleProfilePostUpdated = (updatedPost: Post, openDetails = true) => {
    const previousPost = profilePosts.find((post) => post.id === updatedPost.id);
    const heatDelta = previousPost
      ? updatedPost.engagementCredits - previousPost.engagementCredits
      : 0;
    setProfilePosts((current) =>
      current.map((post) => post.id === updatedPost.id ? updatedPost : post)
    );
    if (openDetails) setSelectedPost(updatedPost);

    if (heatDelta !== 0) {
      setOwnStats((current) =>
        current && profile && updatedPost.author.id === profile._id
          ? { ...current, heat: current.heat + heatDelta }
          : current
      );
      setPublicProfile((current) =>
        current && updatedPost.author.id === current._id
          ? { ...current, heat: current.heat + heatDelta }
          : current
      );
    }
  };

  const handleProfilePostDeleted = (postId: string) => {
    const deletedPost = profilePosts.find((post) => post.id === postId);
    setProfilePosts((current) => current.filter((post) => post.id !== postId));
    setSelectedPost(null);
    if (!deletedPost || deletedPost.status !== "active") return;
    setOwnStats((current) =>
      current && current._id === deletedPost.author.id
        ? {
            ...current,
            postCount: Math.max(0, current.postCount - 1),
            heat: Math.max(0, current.heat - deletedPost.engagementCredits),
          }
        : current
    );
    setPublicProfile((current) =>
      current && current._id === deletedPost.author.id
        ? {
            ...current,
            postCount: Math.max(0, current.postCount - 1),
            heat: Math.max(0, current.heat - deletedPost.engagementCredits),
          }
        : current
    );
  };

  const handleFollowListChanged = (
    _userId: string,
    isFollowing: boolean,
    previousFollowing: boolean
  ) => {
    if (isFollowing === previousFollowing || !profile) return;
    setOwnStats((current) => current
      ? {
          ...current,
          followingCount: Math.max(
            0,
            current.followingCount + (isFollowing ? 1 : -1)
          ),
        }
      : current);
  };

  const handlePostCreated = (post: Post) => {
    const authenticatedUserId = user?.id || user?._id;
    const createdByAuthenticatedUser =
      Boolean(authenticatedUserId) && post.author.id === authenticatedUserId;
    const viewingAuthenticatedProfile =
      !userId || userId === authenticatedUserId;

    if (createdByAuthenticatedUser && viewingAuthenticatedProfile) {
      setProfilePosts((current) => [
        post,
        ...current.filter((item) => item.id !== post.id),
      ]);
      setOwnStats((current) =>
        current ? { ...current, postCount: current.postCount + 1 } : current
      );
      setPublicProfile((current) =>
        current && current._id === authenticatedUserId
          ? { ...current, postCount: current.postCount + 1 }
          : current
      );
    }
    setCreatePostOpen(false);
    setError(null);
  };

  const uploadPhoto = async (file: File) => {
    setPhotoBusy(true);
    setError(null);
    try {
      const updated = await profileService.uploadPhoto(file);
      setProfile(updated);
      updateUser({ profilePhoto: updated.profilePhoto });
      return updated.profilePhoto;
    } catch (caught) {
      setError(getApiErrorMessage(caught));
      return null;
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleLogout = async () => {
    setLogoutBusy(true);
    setError(null);
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    } finally {
      setLogoutBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="dashboard-shell profile-shell">
        <MainHeader user={user} onLogout={handleLogout} logoutBusy={logoutBusy} />
        <div className="dashboard-layout profile-dashboard-layout">
          <MainSidebar
            activePage="profile"
            canCreatePosts={canCreatePosts}
            onCreatePost={() => setCreatePostOpen(true)}
          />
          <main className="profile-page">
            <p className="route-loading">Loading profile…</p>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-shell profile-shell">
      <MainHeader user={user} onLogout={handleLogout} logoutBusy={logoutBusy} />
      <div className="dashboard-layout profile-dashboard-layout">
        <MainSidebar
          activePage="profile"
          canCreatePosts={canCreatePosts}
          onCreatePost={() => setCreatePostOpen(true)}
        />
        <main className="profile-page">
          <header className="profile-page-header">
            <Link
              to={previousProfilePath ?? "/dashboard"}
              className="profile-back"
            >
              <ArrowLeft aria-hidden="true" />
              {previousProfilePath ? "Back to profile" : "Back to dashboard"}
            </Link>
          </header>
          <div className="profile-page-content">
        {error && (
          <div className="profile-notice profile-notice-error" role="alert">
            <span>{error}</span>
            {profileLoadFailed && (
              <button
                className="button button-secondary"
                type="button"
                onClick={() => {
                  setError(null);
                  setResolvedKey(null);
                  setProfileRetry((attempt) => attempt + 1);
                }}
              >
                Try again
              </button>
            )}
          </div>
        )}
        {publicProfile && (
          <>
            <section className="profile-card profile-information public-profile-card">
              <div className="profile-mobile-summary">
                <div className="profile-photo-column">
                  {publicProfile.profilePhoto ? (
                    <img className="profile-photo" src={publicProfile.profilePhoto} alt={`${publicProfile.username}'s profile`} />
                  ) : (
                    <div className="profile-photo profile-photo-default" aria-label={`${publicProfile.username}'s default avatar`}>
                      {publicProfile.username.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="profile-details">
                  <span className="eyebrow">Profile</span>
                  <h1 title={publicProfile.fullName}>{publicProfile.fullName}</h1>
                  <p className="profile-username">@{publicProfile.username}</p>
                <p className="profile-bio" title={publicProfile.bio || "No bio added yet."}>{publicProfile.bio || "No bio added yet."}</p>
                  <div className="profile-stats">
                    <button type="button" onClick={() => undefined}><strong>{formatCount(publicProfile.postCount)}</strong><span>Posts</span></button>
                    <button type="button" onClick={() => setFollowList("followers")}><strong>{formatCount(publicProfile.followersCount)}</strong><span>Followers</span></button>
                    <button type="button" onClick={() => setFollowList("following")}><strong>{formatCount(publicProfile.followingCount)}</strong><span>Following</span></button>
                    {publicProfile.roles.includes("creator") && (
                      <div>
                        <strong>{formatCount(publicProfile.heat)}</strong>
                        <span><Flame className="profile-stats-heat-icon" aria-hidden="true" />Heat</span>
                      </div>
                    )}
                    {publicProfile.roles.includes("fan") && (
                      <div>
                        <strong>{formatCount(publicProfile.firesGiven)}</strong>
                        <span><Flame className="profile-stats-heat-icon" aria-hidden="true" />Fires Given</span>
                      </div>
                    )}
                  </div>
              {!publicProfile.isOwnProfile && (
                <div className="profile-public-actions">
                  <FollowButton
                    userId={publicProfile._id}
                    roles={publicProfile.roles}
                    isFollowing={publicProfile.isFollowing}
                    onChanged={(isFollowing) =>
                      setPublicProfile((current) => current
                        ? {
                            ...current,
                            isFollowing,
                            followersCount: current.isFollowing === isFollowing
                              ? current.followersCount
                              : current.followersCount + (isFollowing ? 1 : -1),
                          }
                        : current)
                    }
                  />
                </div>
              )}
              </div>
              </div>
            </section>
          </>
        )}
        {profile && (
          <>
            {ownStats ? (
              <ProfileCard
                profile={profile}
                photoBusy={photoBusy}
                onUpload={uploadPhoto}
                onEdit={() => setEditOpen(true)}
                onLogout={handleLogout}
                logoutBusy={logoutBusy}
                postCount={ownStats.postCount}
                followersCount={ownStats.followersCount}
                followingCount={ownStats.followingCount}
                heat={ownStats.heat}
                firesGiven={ownStats.firesGiven}
                onFollowers={() => setFollowList("followers")}
                onFollowing={() => setFollowList("following")}
              />
            ) : (
              <ProfileCard
                profile={profile}
                photoBusy={photoBusy}
                onUpload={uploadPhoto}
                onEdit={() => setEditOpen(true)}
                onLogout={handleLogout}
                logoutBusy={logoutBusy}
                postCount={0}
                followersCount={0}
                followingCount={0}
                heat={0}
                firesGiven={0}
                statsLoading
                onFollowers={() => setFollowList("followers")}
                onFollowing={() => setFollowList("following")}
              />
            )}
            {editOpen && (
              <EditProfileModal profile={profile} busy={profileBusy}
                onClose={() => setEditOpen(false)} onSave={saveProfile} />
            )}
          </>
        )}
        {(publicProfile || profile) && (
          <section className="profile-post-grid-section" aria-labelledby="profile-posts-title">
            <div className="profile-post-tabs" role="tablist" aria-label="Profile content">
              <span className="profile-post-tab profile-post-tab-active" role="tab" aria-selected="true">Posts</span>
            </div>
            {profilePosts.length === 0 ? error ? null : (
              <p className="posts-status">No posts yet.</p>
            ) : (
              <div className="profile-post-grid">
                {profilePosts.map((post) => (
                  <article className="profile-post-grid-card" key={post.id}>
                    <button
                      type="button"
                      className="profile-post-grid-item"
                      onClick={() => setSelectedPost(post)}
                      aria-label={
                        post.mediaType === "video"
                          ? "Open video post details"
                          : "Open image post details"
                      }
                    >
                      <PostMediaThumbnail
                        key={`${post.id}:${post.profileGridUrl || post.posterUrl || post.mediaUrl}`}
                        post={post}
                      />
                    </button>
                    <div className="profile-post-mobile-info">
                      <div className="profile-post-mobile-meta-row">
                        <PostFireButton
                          post={post}
                          onUpdated={(updatedPost) => handleProfilePostUpdated(updatedPost, false)}
                        />
                      </div>
                      {(post.caption || post.hashtags?.length > 0) && (
                        <p className="profile-post-mobile-caption">
                          <strong>{post.author.fullName}</strong>
                          {post.caption ? ` ${post.caption}` : ""}
                          {post.hashtags?.length > 0
                            ? ` ${post.hashtags.map((tag) => `#${tag}`).join(" ")}`
                            : ""}
                        </p>
                      )}
                      <PostTimestamp createdAt={post.createdAt} />
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {profile && !profile.roles.includes("creator") && (
          <AccountTypeSelector roles={profile.roles} busy={roleBusy} onSave={saveRoles} />
        )}
        {followList && (profile || publicProfile) && (
          <FollowListModal
            userId={publicProfile?._id || profile?._id || ""}
            currentUserId={user?.id}
            mode={followList}
            onClose={() => setFollowList(null)}
            onFollowChanged={handleFollowListChanged}
          />
        )}
        {selectedPost && (
          <PostDetailModal
            key={selectedPost.id}
            post={selectedPost}
            onClose={() => setSelectedPost(null)}
            onUpdated={handleProfilePostUpdated}
            onDeleted={handleProfilePostDeleted}
          />
        )}
          </div>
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
