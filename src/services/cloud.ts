import type { ThemeId } from '../theme';
import type { CharacterInput, Persona, Status } from '../types/models';
import type { CloudCharacter, CloudDispatch, SocialRepository } from './social';

export function characterFields(input: CharacterInput) {
  const { species, occupation, ability, weakness, alignment, mission, backstory } = input;
  const attributes: NonNullable<CloudCharacter['attributes']> = Object.fromEntries(Object.entries({
    species, occupation, ability, weakness, alignment, mission, backstory,
  }).flatMap(([k, v]) => v?.trim() ? [[k, v.trim()]] : []));
  const tags = input.tags?.split(',').map(tag => tag.trim()).filter(Boolean);
  if (tags?.length) attributes.tags = tags;
  return {
    display_name: input.name.trim(), introduction: input.description?.trim() || null,
    attributes: Object.keys(attributes).length ? attributes : null,
  };
}

export function asPersona(row: CloudCharacter): Persona {
  return {
    ...row.attributes, cloudPortrait: row.portrait_path ?? undefined, id: row.id, name: row.display_name, createdAt: row.created_at,
    visibility: row.visibility, description: row.introduction ?? '', tags: row.attributes?.tags ?? [],
    species: row.attributes?.species ?? '', currentForm: '', currentState: '', coreMood: '', catchphrase: '',
  };
}

export function asStatus(row: CloudDispatch): Status {
  return {
    id: row.id, personaId: row.character_id, content: row.content, moodTag: row.mood ?? '',
    createdAt: row.created_at, responseBoundary: 'No replies', visibility: row.visibility,
  };
}

type Preferences = { activeId: string; themeId: ThemeId };
type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

// The device remembers presentation preferences only. An older installation's
// character list is never used for ownership, selection or profile lookup.
export function cloudPreferences(storage: Storage, scope: string, themes: readonly { id: ThemeId }[]) {
  if (!/^[a-z0-9.-]+-[a-f0-9-]{36}$/i.test(scope)) throw new Error('Invalid scope');
  const key = 'absurd-social-lab/cloud/' + scope;
  let previous: Preferences | undefined;
  let pending = Promise.resolve();
  return {
    async load(): Promise<Preferences> {
      previous = undefined;
      await pending.catch(() => {});
      const raw = await storage.getItem(key);
      const data = raw === null ? { version: 2, activeId: '', themeId: themes[0].id } : JSON.parse(raw);
      // v1 also contained an untrusted ids array. Discard it on the next preference change.
      if ((data?.version !== 1 && data?.version !== 2) ||
          typeof data.activeId !== 'string' || !themes.some(t => t.id === data.themeId)) {
        throw new Error('Invalid cloud preferences');
      }
      previous = { activeId: data.activeId, themeId: data.themeId };
      return { ...previous };
    },
    save({ activeId, themeId }: Preferences) {
      if (!previous) throw new Error('Restore first');
      pending = pending.catch(() => {}).then(async () => {
        if (previous?.activeId === activeId && previous.themeId === themeId) return;
        await storage.setItem(key, JSON.stringify({ version: 2, activeId, themeId }));
        previous = { activeId, themeId };
      });
      return pending;
    },
  };
}

export async function saveDispatch(repo: SocialRepository, author: Persona, content: string,
  mood: string, publish: boolean) {
  if (publish && author.visibility !== 'community') throw new Error('Private character');
  const draft = await repo.createDispatch(author.id, { content: content.trim(), mood: mood.trim() || null });
  if (!publish) return 'private';
  try {
    await repo.setDispatchVisibility(draft.id, 'community');
    return 'community';
  } catch {
    // The insert succeeded. Never retry by inserting a duplicate.
    return 'check-profile';
  }
}
