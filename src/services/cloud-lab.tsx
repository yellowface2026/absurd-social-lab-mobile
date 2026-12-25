import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@/auth/provider';
import { themes, type ThemeId } from '@/theme';
import type { CharacterInput, Persona } from '@/types/models';
import { asPersona, characterFields, cloudPreferences, saveDispatch } from './cloud';
import { createSocialRepository, type SocialRepository, type Visibility } from './social';

type Ready = {
  repo: SocialRepository;
  preferences: ReturnType<typeof cloudPreferences>;
  personas: Persona[];
  activeId: string;
  themeId: ThemeId;
};

// The parent is keyed by verified project and account. Guests never enter here.
export function useCloudLab() {
  const { scope, openMemberClient } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  const [state, setState] = useState<Ready>();
  const [failed, setFailed] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    const lifetime = new AbortController();
    async function restore() {
      const repo = createSocialRepository(openMemberClient(), lifetime.signal);
      const preferences = cloudPreferences(AsyncStorage, scope, themes);
      const prefs = await preferences.load();
      const personas = (await repo.myCharacters()).map(asPersona);
      if (!lifetime.signal.aborted) setState({
        repo, preferences, personas, themeId: prefs.themeId,
        activeId: personas.find(p => p.id === prefs.activeId)?.id ?? personas[0]?.id ?? '',
      });
    }
    restore().catch(() => { if (!lifetime.signal.aborted) setError(true); });
    return () => lifetime.abort();
  }, [scope, openMemberClient, attempt]);

  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!state) return;
    let current = true;
    state.preferences.save({ activeId: state.activeId, themeId: state.themeId })
      .then(() => { if (current) setFailed(false); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [state, retry]);

  if (!state) return { error, retry: () => { setError(false); setAttempt(n => n + 1); } };
  const { repo, personas, activeId, themeId } = state;
  const active = personas.find(p => p.id === activeId);

  async function write<T>(operation: () => Promise<T>) {
    if (writing.current) throw new Error('Save already in progress');
    writing.current = true;
    try { return await operation(); } finally { writing.current = false; }
  }

  function replace(persona: Persona, created = false) {
    setState(prev => prev && ({
      ...prev, activeId: created ? persona.id : prev.activeId,
      personas: created ? [persona, ...prev.personas] : prev.personas.map(p => p.id === persona.id ? persona : p),
    }));
  }

  const lab = {
    personas, active, themeId, failed, retrySave: () => setRetry(n => n + 1),
    selectPersona: (id: string) => setState(prev => prev && ({ ...prev, activeId: id })),
    setTheme: (id: ThemeId) => setState(prev => prev && ({ ...prev, themeId: id })),
    savePersona: (input: CharacterInput, id?: string) => write(async () => {
      const body = characterFields(input);
      const row = id ? await repo.editCharacter(id, body) : await repo.createCharacter(body);
      replace(asPersona(row), !id);
    }),
    post: (content: string, mood: string, publish = false) => write(async () => {
      if (!active) throw new Error('Choose a character');
      return saveDispatch(repo, active, content, mood, publish);
    }),
    statuses: [],
    cloud: {
      repo,
      setCharacterVisibility: (id: string, value: Visibility) => write(async () => {
        replace(asPersona(await repo.setCharacterVisibility(id, value)));
      }),
      setPostVisibility: (id: string, value: Visibility) => write(() => repo.setDispatchVisibility(id, value)),
    },
  };
  return { lab };
}
