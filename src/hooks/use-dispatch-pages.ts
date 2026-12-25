import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { createHeart, interactionsEnabled } from '@/logic/interactions';
import { asPersona, asStatus } from '@/services/cloud';
import type { FeedCursor, SocialRepository } from '@/services/social';

type Page<T> = { items: T[]; next: FeedCursor | null };

function useDispatchPages<T>(fetchPage: (cursor?: FeedCursor) => Promise<Page<T>>) {
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<FeedCursor | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const revision = useRef(0);

  const load = useCallback(async (before?: FeedCursor) => {
    const ticket = ++revision.current;
    setStatus('loading');
    if (!before) {
      // Remove stale content on refocus, including posts by hidden authors.
      setItems([]);
      setNext(null);
    }
    try {
      const incoming = await fetchPage(before);
      if (ticket !== revision.current) return;
      setItems(prev => before ? [...prev, ...incoming.items] : incoming.items);
      setNext(incoming.next);
      setStatus('ready');
    } catch {
      if (ticket === revision.current) setStatus('failed');
    }
  }, [fetchPage]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { revision.current++; };
  }, [load]));

  return { items, next, status, refresh: () => load(), more: () => load(next ?? undefined) };
}

export function useCommunityFeed(repo: SocialRepository, actor?: string) {
  return useDispatchPages(useCallback(async (before?: FeedCursor) => {
    const { items, next } = await repo.communityFeed(before);
    const summaries = interactionsEnabled
      ? await repo.dispatchCounts(items.map(item => item.dispatch.id), actor).catch(() => undefined)
      : undefined;
    const counts = new Map(summaries?.map(row => [row.id, row]));
    return { next, items: items.flatMap(({ dispatch, author }) => {
      const row = counts.get(dispatch.id);
      // A post withdrawn between the feed and summary reads must disappear.
      if (summaries && !row) return [];
      return [{
        id: dispatch.id, post: asStatus(dispatch), author: asPersona(author),
        heart: row && createHeart(repo, row, actor),
      }];
    }) };
  }, [repo, actor]));
}

export function useCharacterPosts(repo?: SocialRepository, id?: string) {
  const history = useDispatchPages(useCallback(async (before?: FeedCursor) => {
    if (!repo || !id) return { items: [], next: null };
    const { page, next } = await repo.characterPosts(id, before);
    return { next, items: page.map(asStatus) };
  }, [repo, id]));
  return { ...history, posts: history.items.filter(p => p.personaId === id) };
}
