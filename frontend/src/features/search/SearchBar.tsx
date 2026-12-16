import { useEffect, useState } from "react";
import { Image, Search, UserRound } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { getApiErrorMessage } from "../auth/auth.api";
import { PostDetailModal } from "../posts/components/PostDetailModal";
import { subscribePostUpdated } from "../posts/postEvents";
import type { Post } from "../posts/posts.api";
import { apiClient } from "../../services/apiClient";

interface SearchUser {
  id: string;
  username: string;
  fullName: string;
}

interface SearchResults {
  users: SearchUser[];
  posts: Post[];
}

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

export function SearchBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [resultsQuery, setResultsQuery] = useState("");
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const normalizedQuery = query.trim();

  useEffect(() => {
    if (normalizedQuery.length < 2) return;

    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      apiClient
        .get<ApiEnvelope<SearchResults>>("/search", {
          params: { q: normalizedQuery },
          signal: controller.signal,
        })
        .then((response) => {
          setResults(response.data.data);
          setResultsQuery(normalizedQuery);
          setError(null);
          setIsLoading(false);
        })
        .catch((caught: unknown) => {
          if (!controller.signal.aborted) {
            setError(getApiErrorMessage(caught));
            setIsLoading(false);
          }
        });
    }, 250);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [normalizedQuery]);

  useEffect(() => {
    return subscribePostUpdated((updatedPost) => {
      setSelectedPost((current) =>
        current && current.id === updatedPost.id ? updatedPost : current
      );
      setResults((current) =>
        current
          ? {
              ...current,
              posts: current.posts.map((post) =>
                post.id === updatedPost.id ? updatedPost : post
              ),
            }
          : current
      );
    });
  }, []);

  const handlePostUpdated = (updatedPost: Post) => {
    setSelectedPost(updatedPost);
    setResults((current) => current
      ? {
          ...current,
          posts: current.posts.map((post) =>
            post.id === updatedPost.id ? updatedPost : post
          ),
        }
      : current);
  };

  const resultsAreCurrent = resultsQuery === normalizedQuery;
  const hasResults = Boolean(results?.users.length || results?.posts.length);
  const showDropdown =
    isFocused && normalizedQuery.length >= 2 && (isLoading || error || resultsAreCurrent);

  return (
    <>
      <div className="search-control">
        <label className="search-box">
          <Search aria-hidden="true" />
          <input
            type="search"
            aria-label="Search people and posts"
            aria-autocomplete="list"
            aria-expanded={Boolean(showDropdown)}
            aria-controls="search-results"
            placeholder="Search people and posts"
            value={query}
            onFocus={() => setIsFocused(true)}
            onBlur={(event) => {
              const nextFocus = event.relatedTarget;
              if (
                !(nextFocus instanceof Node) ||
                !event.currentTarget.closest(".search-control")?.contains(nextFocus)
              ) {
                setIsFocused(false);
              }
            }}
            onChange={(event) => {
              const nextQuery = event.target.value;
              const nextNormalizedQuery = nextQuery.trim();
              setQuery(nextQuery);
              if (nextNormalizedQuery !== normalizedQuery) {
                setError(null);
                setIsLoading(nextNormalizedQuery.length >= 2);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setIsFocused(false);
            }}
          />
        </label>
        {showDropdown && (
          <div className="search-results" id="search-results">
            {isLoading && <p className="search-message" role="status">Searching…</p>}
            {error && <p className="search-message search-error" role="alert">{error}</p>}
            {!isLoading && !error && resultsAreCurrent && !hasResults && (
              <p className="search-message">No people or posts found.</p>
            )}
            {!isLoading && !error && resultsAreCurrent && results && (
              <>
                {results.users.length > 0 && (
                  <section className="search-result-group" aria-label="People">
                    <h2>People</h2>
                    {results.users.map((person) => (
                      <button
                        className="search-result"
                        type="button"
                        key={person.id}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          setQuery("");
                          setResults(null);
                          setIsFocused(false);
                          navigate(`/profile/${person.id}`, {
                            state: { from: location.pathname },
                          });
                        }}
                      >
                        <UserRound aria-hidden="true" />
                        <span>
                          <strong>{person.fullName}</strong>
                          <small>@{person.username}</small>
                        </span>
                      </button>
                    ))}
                  </section>
                )}
                {results.posts.length > 0 && (
                  <section className="search-result-group" aria-label="Posts">
                    <h2>Posts</h2>
                    {results.posts.map((post) => (
                      <button
                        className="search-result"
                        type="button"
                        key={post.id}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          setSelectedPost(post);
                          setIsFocused(false);
                        }}
                      >
                        <Image aria-hidden="true" />
                        <span>
                          <strong>{post.caption || "Post without a caption"}</strong>
                          <small>by @{post.author.username}</small>
                        </span>
                      </button>
                    ))}
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </div>
      {selectedPost && (
        <PostDetailModal
          key={selectedPost.id}
          post={selectedPost}
          onClose={() => setSelectedPost(null)}
          onUpdated={handlePostUpdated}
          onDeleted={() => setSelectedPost(null)}
        />
      )}
    </>
  );
}
