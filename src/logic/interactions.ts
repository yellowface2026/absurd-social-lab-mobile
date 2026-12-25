import type { Counts, SocialRepository } from '../services/social';
import type { Persona } from '../types/models';

// Only enable after the pinned mobile migration and hosted two-member suite pass.
export const interactionsEnabled = false;

// Keep even the ID of a private selection out of community requests.
export function communityActor(active?: Pick<Persona, 'id' | 'visibility'>) {
  return active?.visibility === 'community' ? active.id : undefined;
}

// One instance per loaded row and selection. Virtualized cells can remount
// without losing a pending heart. A late response cannot update a new page.
export function createHeart(repo: Pick<SocialRepository, 'setLike'>, initial: Counts, actor?: string) {
  let state = { ...initial, pending: false, failed: false };
  const listeners = new Set<() => void>();
  function publish(next: typeof state) {
    state = next;
    listeners.forEach(listener => listener());
  }
  return {
    read: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async toggle() {
      if (!actor || !state.canInteract || state.pending) return;
      const previous = state;
      const liked = !previous.liked;
      publish({ ...previous, liked, likes: previous.likes + (liked ? 1 : -1), pending: true, failed: false });
      try {
        const saved = await repo.setLike(previous.id, actor, liked);
        publish({ ...saved, pending: false, failed: false });
      } catch {
        publish({ ...previous, failed: true });
      }
    },
  };
}

export type Heart = ReturnType<typeof createHeart>;
