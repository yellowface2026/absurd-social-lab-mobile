import type { SupabaseClient } from '@supabase/supabase-js';

// Deliberately separate from LabData. No snapshot, portrait writes or import API.
export type Visibility = 'private' | 'community';
const attributeKeys = [
  'species', 'occupation', 'ability', 'weakness', 'alignment', 'mission', 'backstory',
] as const;
type Attributes = Partial<Record<typeof attributeKeys[number], string>> & { tags?: string[] };
type CharacterFields = { display_name: string; introduction?: string | null; attributes?: Attributes | null };
type DispatchFields = { content: string; mood?: string | null };
type Metadata = { id: string; created_at: string; updated_at: string; visibility: Visibility };
export type CloudCharacter = Metadata & Required<CharacterFields> & { portrait_path: string | null };
export type CloudDispatch = Metadata & Required<DispatchFields> & { character_id: string };
export type FeedCursor = Pick<Metadata, 'created_at' | 'id'>;

const characterColumns = 'id,display_name,introduction,attributes,portrait_path,visibility,created_at,updated_at';
const replyColumns = 'id,dispatch_id,character_id,content,created_at';
const dispatchColumns = 'id,character_id,content,mood,visibility,created_at,updated_at';

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error('Invalid social data');
}

function uuid(value: unknown) {
  check(typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value));
  return value;
}

// Keep the original microseconds for keyset pagination. Never interpolate unchecked
// text in PostgREST's raw or() expression.
function timestamp(value: unknown) {
  check(typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
    Number.isFinite(Date.parse(value)));
  return value;
}

function visibility(value: unknown) {
  check(value === 'private' || value === 'community');
  return value;
}

function fields(value: unknown, allowed: readonly string[]): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => allowed.includes(key)));
}

function text(value: unknown) {
  check(typeof value === 'string');
  return value;
}

function attributes(value: unknown): Attributes | null {
  if (value === null) return null;
  fields(value, [...attributeKeys, 'tags']);
  const result: Attributes = {};
  for (const key of attributeKeys) {
    if (value[key] !== undefined) result[key] = text(value[key]);
  }
  if (value.tags !== undefined) {
    check(Array.isArray(value.tags));
    result.tags = value.tags.map(text);
  }
  return result;
}

function metadata(row: Record<string, unknown>): Metadata {
  return {
    id: uuid(row.id), visibility: visibility(row.visibility),
    created_at: timestamp(row.created_at), updated_at: timestamp(row.updated_at),
  };
}

function character(row: unknown): CloudCharacter {
  fields(row, characterColumns.split(','));
  const path = row.portrait_path;
  if (path !== null) {
    check(typeof path === 'string' && path.startsWith(uuid(row.id) + '/') && path.endsWith('.jpg'));
    uuid(path.slice(37, -4));
  }
  return {
    ...metadata(row), portrait_path: path, display_name: text(row.display_name), attributes: attributes(row.attributes),
    introduction: row.introduction === null ? null : text(row.introduction),
  };
}

function dispatch(row: unknown): CloudDispatch {
  fields(row, dispatchColumns.split(','));
  return {
    ...metadata(row), character_id: uuid(row.character_id), content: text(row.content),
    mood: row.mood === null ? null : text(row.mood),
  };
}

function counts(row: unknown) {
  fields(row, ['dispatch_id', 'likes', 'replies', 'liked', 'can_interact']);
  const { likes, replies, liked, can_interact } = row;
  check(typeof likes === 'number' && Number.isSafeInteger(likes) && likes >= 0);
  check(typeof replies === 'number' && Number.isSafeInteger(replies) && replies >= 0);
  check(typeof liked === 'boolean' && typeof can_interact === 'boolean' && (!liked || (can_interact && likes > 0)));
  return { id: uuid(row.dispatch_id), likes, replies, liked, canInteract: can_interact };
}
export type Counts = ReturnType<typeof counts>;

function reply(row: unknown) {
  fields(row, replyColumns.split(','));
  return {
    id: uuid(row.id), dispatch_id: uuid(row.dispatch_id), character_id: uuid(row.character_id),
    created_at: timestamp(row.created_at), content: text(row.content),
  };
}

function characterInput(value: Partial<CharacterFields>) {
  fields(value, ['display_name', 'introduction', 'attributes']);
  const result: Partial<CharacterFields> = {};
  if (value.display_name !== undefined) result.display_name = text(value.display_name).trim();
  if (value.introduction !== undefined) result.introduction = value.introduction === null ? null : text(value.introduction);
  if (value.attributes !== undefined) result.attributes = attributes(value.attributes);
  check(Object.keys(result).length);
  return result;
}

function dispatchInput(value: Partial<DispatchFields>) {
  fields(value, ['content', 'mood']);
  const result: Partial<DispatchFields> = {};
  if (value.content !== undefined) result.content = text(value.content);
  if (value.mood !== undefined) result.mood = value.mood === null ? null : text(value.mood);
  check(Object.keys(result).length);
  return result;
}

type Query = PromiseLike<{ data: unknown; error: unknown }>;

// Inject a client bound to one verified project and account. Abort the lifetime
// on logout, expiry or identity change, including between the two feed requests.
export function createSocialRepository(client: Pick<SupabaseClient, 'schema'>, lifetime: AbortSignal) {
  const db = client.schema('asl_social');
  function active() {
    if (lifetime.aborted) throw new Error('Account changed');
  }

  async function rows<T>(query: Query, parse: (value: unknown) => T) {
    active();
    const response = await Promise.resolve(query).catch(() => null);
    active();
    // Database details can contain private values. Never forward raw errors.
    if (!response || response.error || !Array.isArray(response.data)) {
      throw new Error('Social request failed');
    }
    return response.data.map(parse);
  }

  async function one<T>(query: Query, parse: (value: unknown) => T) {
    const result = await rows(query, parse);
    active();
    if (result.length !== 1) throw new Error('Record unavailable');
    return result[0];
  }

  function updateCharacter(id: string, patch: Partial<CharacterFields> | { visibility: Visibility }) {
    return one(db.from('characters').update(patch).eq('id', uuid(id))
      .select(characterColumns).abortSignal(lifetime), character);
  }

  function updateDispatch(id: string, patch: Partial<DispatchFields> | { visibility: Visibility }) {
    return one(db.from('dispatches').update(patch).eq('id', uuid(id))
      .select(dispatchColumns).abortSignal(lifetime), dispatch);
  }

  async function dispatchPage(before: FeedCursor | undefined, size: number, authorId?: string) {
    check(Number.isInteger(size) && size >= 1 && size <= 30);
    const table = db.from('dispatches').select(dispatchColumns);
    const query = (authorId === undefined ? table.eq('visibility', 'community') : table.eq('character_id', uuid(authorId)))
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(size + 1);
    if (before) {
      const date = timestamp(before.created_at);
      query.or(`created_at.lt.${date},and(created_at.eq.${date},id.lt.${uuid(before.id)})`);
    }
    const page = await rows(query.abortSignal(lifetime), dispatch);
    active();
    const last = page[size - 1];
    const next = page.length > size ? { created_at: last.created_at, id: last.id } : null;
    return { page: page.slice(0, size), next };
  }

  // A refresh or a navigation during a write must not race an older count
  // back onto the screen. Scope pending requests to this verified client.
  const pending = new Map<string, Promise<unknown>>();
  async function interaction<T>(id: string, operation: () => Promise<T>) {
    if (pending.has(id)) throw new Error('Interaction in progress');
    const request = operation();
    pending.set(id, request);
    try { return await request; } finally { pending.delete(id); }
  }

  return {
    async dispatchCounts(ids: string[], actor?: string) {
      check(ids.length <= 30);
      if (!ids.length) return [];
      const targets = ids.map(uuid);
      await Promise.allSettled(targets.map(id => pending.get(id)));
      const result = await rows(db.rpc('dispatch_counts', { targets, actor: actor ? uuid(actor) : null })
        .abortSignal(lifetime), counts);
      check(result.every(row => targets.includes(row.id) && (actor || !row.canInteract)));
      return result;
    },
    setLike(id: string, actor: string, wanted: boolean) {
      return interaction(id, async () => {
        check(typeof wanted === 'boolean');
        const result = await one(db.rpc('set_dispatch_like', { target: uuid(id), actor: uuid(actor), wanted })
          .abortSignal(lifetime), counts);
        check(result.id === id && result.canInteract);
        return result;
      });
    },
    addReply(id: string, actor: string, content: string) {
      return interaction(id, async () => {
        const body = { dispatch_id: uuid(id), character_id: uuid(actor), content: text(content).trim() };
        check(body.content && body.content.length <= 500);
        const result = await one(db.from('replies').insert(body).select(replyColumns).abortSignal(lifetime), reply);
        check(result.dispatch_id === id && result.character_id === actor);
        return result;
      });
    },
    deleteReply(id: string, replyId: string) {
      return interaction(id, async () => {
        const result = await one(db.from('replies').delete().eq('dispatch_id', uuid(id)).eq('id', uuid(replyId))
          .select('id').abortSignal(lifetime), row => {
          fields(row, ['id']);
          return uuid(row.id);
        });
        check(result === replyId);
      });
    },
    async replies(id: string, after?: FeedCursor, size = 20) {
      check(Number.isInteger(size) && size >= 1 && size <= 30);
      const query = db.from('replies').select(replyColumns + ',author:characters!inner(' + characterColumns + ')')
        .eq('dispatch_id', uuid(id)).eq('author.visibility', 'community')
        .order('created_at').order('id').limit(size + 1);
      if (after) {
        const date = timestamp(after.created_at);
        query.or(`created_at.gt.${date},and(created_at.eq.${date},id.gt.${uuid(after.id)})`);
      }
      const page = await rows(query.abortSignal(lifetime), row => {
        fields(row, [...replyColumns.split(','), 'author']);
        const { author: embedded, ...data } = row;
        const item = reply(data);
        const author = character(embedded);
        check(item.dispatch_id === id && author.id === item.character_id && author.visibility === 'community');
        return { ...item, author };
      });
      const last = page[size - 1];
      const next = page.length > size ? { created_at: last.created_at, id: last.id } : null;
      return { items: page.slice(0, size), next };
    },
    async myCharacters() {
      // Only server-issued IDs from this verified session can enter the picker.
      // Load normal profile projections under the existing RLS in bounded batches.
      const ids = await rows(db.rpc('my_character_ids').abortSignal(lifetime), uuid);
      const found = new Map<string, CloudCharacter>();
      for (let i = 0; i < ids.length; i += 50) {
        const batch = ids.slice(i, i + 50);
        const page = await rows(db.from('characters').select(characterColumns)
          .in('id', batch).abortSignal(lifetime), character);
        for (const item of page) {
          check(batch.includes(item.id));
          found.set(item.id, item);
        }
      }
      active();
      return [...found.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    characterPosts(id: string, before?: FeedCursor) {
      return dispatchPage(before, 30, id);
    },
    getCharacter(id: string) {
      return one(db.from('characters').select(characterColumns).eq('id', uuid(id))
        .abortSignal(lifetime), character);
    },
    createCharacter(input: CharacterFields) {
      const body = characterInput(input);
      check(body.display_name);
      return one(db.from('characters').insert(body).select(characterColumns).abortSignal(lifetime), character);
    },
    editCharacter(id: string, input: Partial<CharacterFields>) {
      return updateCharacter(id, characterInput(input));
    },
    setCharacterVisibility(id: string, value: Visibility, expectedPortrait?: string) {
      if (visibility(value) === 'private') return updateCharacter(id, { visibility: value });
      // A stale device must not share a different photo added on another device.
      const share = db.from('characters').update({ visibility: value }).eq('id', uuid(id));
      const checked = expectedPortrait ? share.eq('portrait_path', expectedPortrait) : share.is('portrait_path', null);
      return one(checked.select(characterColumns).abortSignal(lifetime), character);
    },
    getDispatch(id: string) {
      return one(db.from('dispatches').select(dispatchColumns).eq('id', uuid(id))
        .abortSignal(lifetime), dispatch);
    },
    createDispatch(characterId: string, input: DispatchFields) {
      const body = dispatchInput(input);
      check(body.content?.trim());
      return one(db.from('dispatches').insert({ character_id: uuid(characterId), ...body })
        .select(dispatchColumns).abortSignal(lifetime), dispatch);
    },
    editDispatch(id: string, input: Partial<DispatchFields>) {
      return updateDispatch(id, dispatchInput(input));
    },
    setDispatchVisibility(id: string, value: Visibility) {
      return updateDispatch(id, { visibility: visibility(value) });
    },
    async communityFeed(before?: FeedCursor, size = 20) {
      // Advance over hidden parents too. A short or empty page can still have a cursor.
      const { page, next } = await dispatchPage(before, size);
      const posts = page.filter(post => post.visibility === 'community');
      const ids = [...new Set(posts.map(post => post.character_id))];
      // The embedded composite join needs owner_id. Keep that column inaccessible.
      const authors = ids.length ? await rows(db.from('characters').select(characterColumns)
        .eq('visibility', 'community').in('id', ids).abortSignal(lifetime), character) : [];
      active();
      const byId = new Map(authors.map(author => [author.id, author]));
      const items = posts.flatMap(post => {
        const author = byId.get(post.character_id);
        return author?.visibility === 'community' ? [{ dispatch: post, author }] : [];
      });
      return { items, next };
    },
  };
}

export type SocialRepository = ReturnType<typeof createSocialRepository>;
