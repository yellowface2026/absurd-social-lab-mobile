import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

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

export function useCommunityFeed(repo: SocialRepository) {
  return useDispatchPages(useCallback(async (before?: FeedCursor) => {
    const { items, next } = await repo.communityFeed(before);
    return { next, items: items.map(({ dispatch, author }) => ({
      id: dispatch.id, post: asStatus(dispatch), author: asPersona(author),
    })) };
  }, [repo]));
}

export function useCharacterPosts(repo?: SocialRepository, id?: string) {
  const history = useDispatchPages(useCallback(async (before?: FeedCursor) => {
    if (!repo || !id) return { items: [], next: null };
    const { page, next } = await repo.characterPosts(id, before);
    return { next, items: page.map(asStatus) };
  }, [repo, id]));
  return { ...history, posts: history.items.filter(p => p.personaId === id) };
}
