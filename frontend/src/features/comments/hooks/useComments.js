/**
 * Comments for one title. Everyone reads; writing and liking need an account
 * (guests are sent to sign in by the components).
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import useAuth from "../../auth/hooks/useAuth";
import {
  deleteComment,
  editComment,
  fetchComments,
  fetchRecentComments,
  fetchReplies,
  postComment,
  reportComment,
  setLike,
} from "../api/commentService";

// Keys include the viewer, because liked_by_me / is_mine differ per user.
const viewerKey = (user) => user?.id ?? "guest";
export const commentsKey = (user, mediaType, tmdbId, sort) =>
  ["comments", viewerKey(user), "title", mediaType, String(tmdbId), ...(sort ? [sort] : [])];
const repliesKey = (user, commentId) => ["comments", viewerKey(user), "replies", commentId];

export function useComments({ mediaType, tmdbId, sort }) {
  const { user, isLoading } = useAuth();
  return useInfiniteQuery({
    queryKey: commentsKey(user, mediaType, tmdbId, sort),
    queryFn: ({ pageParam }) => fetchComments({ mediaType, tmdbId, sort, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !isLoading && Boolean(mediaType && tmdbId),
  });
}

export function useReplies(commentId, enabled) {
  const { user } = useAuth();
  return useInfiniteQuery({
    queryKey: repliesKey(user, commentId),
    queryFn: ({ pageParam }) => fetchReplies(commentId, { cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

export function useRecentComments(sort) {
  const { user, isLoading } = useAuth();
  return useQuery({
    queryKey: ["comments", viewerKey(user), "recent", sort],
    queryFn: () => fetchRecentComments({ sort, limit: 20 }),
    enabled: !isLoading,
    staleTime: 60_000,
  });
}

/** Apply `update(comment)` to a comment wherever it is cached (lists and reply threads). */
function patchEverywhere(queryClient, id, update) {
  queryClient.setQueriesData({ queryKey: ["comments"] }, (data) => {
    if (!data?.pages) return data;
    return {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        items: page.items.map((c) => (c.id === id ? { ...c, ...update(c) } : c)),
      })),
    };
  });
}

/** Post, reply, edit, delete and like for one title's comments. */
export function useCommentActions({ mediaType, tmdbId, title }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const refreshTitle = () =>
    queryClient.invalidateQueries({ queryKey: commentsKey(user, mediaType, tmdbId) });

  const post = useMutation({
    mutationFn: ({ text, spoiler, parentId }) =>
      postComment({ mediaType, tmdbId, text, spoiler, parentId, title }),
    onSuccess: (comment) => {
      if (comment.parentId) {
        patchEverywhere(queryClient, comment.parentId, (c) => ({ replyCount: c.replyCount + 1 }));
        queryClient.invalidateQueries({ queryKey: repliesKey(user, comment.parentId) });
      } else {
        refreshTitle();
      }
      queryClient.invalidateQueries({ queryKey: ["comments", viewerKey(user), "recent"] });
    },
  });

  const edit = useMutation({
    mutationFn: ({ id, text, spoiler }) => editComment(id, { text, spoiler }),
    onSuccess: (comment) => patchEverywhere(queryClient, comment.id, () => comment),
  });

  const remove = useMutation({
    mutationFn: ({ id }) => deleteComment(id),
    onSuccess: (_data, { parentId }) => {
      if (parentId) {
        patchEverywhere(queryClient, parentId, (c) => ({ replyCount: Math.max(c.replyCount - 1, 0) }));
        queryClient.invalidateQueries({ queryKey: repliesKey(user, parentId) });
      } else {
        refreshTitle();
      }
    },
  });

  // Optimistic: flip immediately, then settle on the server's count (or roll back).
  const like = useMutation({
    mutationFn: ({ id, liked }) => setLike(id, liked),
    onMutate: ({ id, liked }) =>
      patchEverywhere(queryClient, id, (c) => ({
        liked,
        likes: Math.max(c.likes + (liked === c.liked ? 0 : liked ? 1 : -1), 0),
      })),
    onSuccess: (result, { id }) =>
      patchEverywhere(queryClient, id, () => ({ liked: result.liked, likes: result.like_count })),
    onError: (_error, { id, liked }) =>
      patchEverywhere(queryClient, id, (c) => ({ liked: !liked, likes: Math.max(c.likes + (liked ? -1 : 1), 0) })),
  });

  const report = useMutation({
    mutationFn: ({ id, reason }) => reportComment(id, reason),
    onSuccess: (_result, { id }) => patchEverywhere(queryClient, id, () => ({ reported: true })),
  });

  return { post, edit, remove, like, report };
}
