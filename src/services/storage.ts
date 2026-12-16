import type { Persona, Status } from '../types/models';
import type { ThemeId } from '../theme';

export function collectionPaths(scope: string) {
  if (scope === 'guest') {
    return { key: 'absurd-social-lab/local', portraits: 'character-portraits' };
  }
  if (!/^[a-z0-9.-]+-[a-f0-9-]{36}$/i.test(scope)) throw new Error('Invalid collection');
  return {
    key: 'absurd-social-lab/accounts/' + scope,
    portraits: 'character-portraits-' + scope,
  };
}

const version = 2;

export type LabData = {
  personas: Persona[];
  statuses: Status[];
  preferences: { activeId: string; themeId: ThemeId };
};

export interface LabRepository {
  load(): Promise<LabData>;
  save(data: LabData): Promise<void>;
}

type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export class CorruptData extends Error {}
export class UnsupportedVersion extends Error {}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CorruptData();
  return value as Record<string, unknown>;
}

function required(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) throw new CorruptData();
  return value;
}

function optional(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function unique<T extends { id: string }>(values: unknown, parse: (row: Record<string, unknown>) => T) {
  if (!Array.isArray(values)) throw new CorruptData();
  const ids = new Set<string>();
  return values.map(value => parse(record(value))).filter(item => {
    if (ids.has(item.id)) return false;
    ids.add(item.id);
    return true;
  });
}

function readPersona(row: Record<string, unknown>, fallback: string): Persona {
  const dated = Number.isFinite(Date.parse(optional(row.createdAt)));
  return {
    id: required(row.id), name: required(row.name),
    createdAt: dated ? required(row.createdAt) : fallback,
    photo: /^\d+-[a-z0-9]+\.jpg$/.test(optional(row.photo)) ? optional(row.photo) : undefined,
    estimatedDate: !dated || row.estimatedDate === true,
    occupation: optional(row.occupation), ability: optional(row.ability),
    weakness: optional(row.weakness), alignment: optional(row.alignment),
    mission: optional(row.mission), backstory: optional(row.backstory),
    species: optional(row.species), description: optional(row.description),
    currentForm: optional(row.currentForm), currentState: optional(row.currentState),
    coreMood: optional(row.coreMood), catchphrase: optional(row.catchphrase),
    tags: Array.isArray(row.tags) ? row.tags.filter((tag): tag is string => typeof tag === 'string') : [],
  };
}

function readStatus(row: Record<string, unknown>): Status {
  const createdAt = required(row.createdAt);
  if (!Number.isFinite(Date.parse(createdAt))) throw new CorruptData();
  return {
    id: required(row.id), personaId: required(row.personaId), content: required(row.content),
    moodTag: optional(row.moodTag), responseBoundary: optional(row.responseBoundary) || 'No replies',
    visibility: 'Local only', createdAt,
  };
}

function photoNames(data: LabData) {
  return new Set(data.personas.flatMap(p => p.photo ? [p.photo] : []));
}

export function createLocalStore(
  storage: KeyValueStore, themes: readonly { id: ThemeId }[], defaultTheme: ThemeId,
  discardPhoto?: (name: string) => Promise<void>,
  scope = 'guest',
) {
  const { key } = collectionPaths(scope);
  const empty = (): LabData => ({
    personas: [], statuses: [], preferences: { activeId: '', themeId: defaultTheme },
  });

  function decode(raw: string): { data: LabData; migrate: boolean } {
    let source: unknown;
    try {
      source = JSON.parse(raw);
    } catch {
      throw new CorruptData();
    }
    const data = record(source);
    if (typeof data.version !== 'number') throw new CorruptData();
    if (data.version !== 1 && data.version !== version) throw new UnsupportedVersion();
    const statuses = unique(data.statuses, readStatus);
    // A v1 character existed by its first dispatch, or by the time of import.
    const earliest = new Map<string, string>();
    const imported = new Date().toISOString();
    for (const status of statuses) {
      const date = earliest.get(status.personaId) ?? imported;
      if (Date.parse(status.createdAt) < Date.parse(date)) earliest.set(status.personaId, status.createdAt);
    }
    const personas = unique(data.personas, row => readPersona(row, earliest.get(required(row.id)) ?? imported));
    const ids = new Set(personas.map(p => p.id));
    if (statuses.some(s => !ids.has(s.personaId))) throw new CorruptData();
    const preferences = record(data.preferences ?? {});
    const activeId = optional(preferences.activeId);
    const restored: LabData = {
      personas, statuses,
      preferences: {
        activeId: ids.has(activeId) ? activeId : personas[0]?.id ?? '',
        themeId: themes.find(theme => theme.id === preferences.themeId)?.id ?? defaultTheme,
      },
    };
    return { data: restored, migrate: data.version !== version };
  }

  // Serial writes keep older, slower saves from replacing a newer snapshot.
  let pending = Promise.resolve();
  let ready = false;
  let savedPhotos = new Set<string>();
  const repository: LabRepository = {
    async load() {
      ready = false;
      await pending;
      const raw = await storage.getItem(key);
      const { data, migrate } = raw === null ? { data: empty(), migrate: false } : decode(raw);
      if (migrate) {
        await storage.setItem(key, JSON.stringify({ version, ...data }));
      }
      savedPhotos = photoNames(data);
      ready = true;
      return data;
    },
    async save(data) {
      if (!ready) throw new Error('Storage has not been restored');
      const { personas, statuses, preferences } = data;
      const json = JSON.stringify({ version, personas, statuses, preferences });
      const next = photoNames(data);
      const write = pending.then(async () => {
        await storage.setItem(key, json);
        // Keep the last working portrait until its replacement is durably referenced.
        for (const name of savedPhotos) {
          if (!next.has(name)) void discardPhoto?.(name).catch(() => {});
        }
        savedPhotos = next;
      });
      pending = write.catch(() => {});
      return write;
    },
  };

  async function recover() {
    // Only the explicit recovery action may replace corrupt storage, after a backup.
    const raw = await storage.getItem(key);
    if (raw !== null) {
      try {
        decode(raw);
      } catch (error) {
        if (!(error instanceof CorruptData)) throw error;
        await storage.setItem(key + '/damaged-' + Date.now(), raw);
        await storage.setItem(key, JSON.stringify({ version, ...empty() }));
      }
    }
    return repository.load();
  }

  return { ...repository, recover };
}
