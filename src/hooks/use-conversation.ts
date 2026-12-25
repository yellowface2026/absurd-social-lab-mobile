import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { createHeart, type Heart } from '@/logic/interactions';
import { asPersona, asStatus } from '@/services/cloud';
import type { FeedCursor, SocialRepository } from '@/services/social';
import type { Persona, Status } from '@/types/models';

type Conversation = Awaited<ReturnType<SocialRepository['replies']>> & {
  author: Persona;
  post: Status;
  heart: Heart;
};

export function useConversation(repo: SocialRepository, id: string, actor?: string) {
  const [thread, setThread] = useState<Conversation>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState('');
  const revision = useRef(0);
  const writing = useRef(false);

  const load = useCallback(async (after?: FeedCursor, notice = '') => {
    const ticket = ++revision.current;
    setLoading(true);
    setMessage(notice);
    if (!after) setThread(undefined);
    try {
      const [counts] = await repo.dispatchCounts([id], actor);
      if (ticket !== revision.current) return;
      if (!counts) {
        setThread(undefined);
        setMessage('This dispatch is no longer available to the community.');
        return;
      }
      const [post, page] = await Promise.all([repo.getDispatch(id), repo.replies(id, after)]);
      if (ticket !== revision.current) return;
      if (post.visibility !== 'community' || post.id !== id) throw new Error();
      const author = await repo.getCharacter(post.character_id);
      if (author.visibility !== 'community' || author.id !== post.character_id) throw new Error();
      if (ticket !== revision.current) return;
      const heart = createHeart(repo, counts, actor);
      setThread(previous => ({
        post: asStatus(post), author: asPersona(author), heart, next: page.next,
        items: after && previous ? [...previous.items, ...page.items] : page.items,
      }));
    } catch {
      if (ticket !== revision.current) return;
      setThread(undefined);
      setMessage(notice + ' Could not load the conversation. Check your connection and retry.');
    } finally {
      if (ticket === revision.current) setLoading(false);
    }
  }, [repo, id, actor]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { revision.current++; };
  }, [load]));

  async function save(removeId?: string) {
    if (!thread || loading || writing.current || thread.heart.read().pending) return;
    if (!removeId && (!actor || !thread.heart.read().canInteract || !draft.trim())) return;
    const ticket = revision.current;
    writing.current = true;
    setSaving(true);
    setMessage('');
    try {
      if (removeId) await repo.deleteReply(id, removeId);
      else if (actor) await repo.addReply(id, actor, draft);
      if (!removeId) setDraft('');
      if (ticket === revision.current) await load(undefined, removeId ? 'Reply deleted.' : 'Reply posted.');
    } catch {
      if (ticket === revision.current) {
        setMessage('Could not confirm the change. Check your connection and refresh before retrying.');
      }
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  return {
    thread, loading, saving, message, draft, setDraft, save,
    refresh: () => { if (!writing.current) void load(); },
    more: () => { if (thread?.next && !writing.current) void load(thread.next); },
  };
}
