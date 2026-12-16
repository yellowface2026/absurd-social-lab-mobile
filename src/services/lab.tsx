import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { saveCharacter } from '@/logic/personas';
import { defaultTheme, themes, type ThemeId } from '@/theme';
import type { CharacterInput, Status } from '@/types/models';
import { deletePortrait } from './portrait-files';
import { createLocalStore, type LabData, type LabRepository } from './storage';

const local = createLocalStore(AsyncStorage, themes, defaultTheme, deletePortrait);

function useLabState(initial: LabData, repository: LabRepository) {
  const [data, setData] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const { personas, statuses, preferences } = data;
  const active = personas.find(persona => persona.id === preferences.activeId);

  useEffect(() => {
    if (data === initial) return;
    let current = true;
    repository.save(data).then(
      () => { if (current) setFailed(false); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [data, initial, repository, retry]);

  function selectPersona(activeId: string) {
    setData(prev => ({ ...prev, preferences: { ...prev.preferences, activeId } }));
  }

  function setTheme(themeId: ThemeId) {
    setData(prev => ({ ...prev, preferences: { ...prev.preferences, themeId } }));
  }

  function savePersona(input: CharacterInput, id?: string) {
    const now = new Date().toISOString();
    setData(prev => {
      const result = saveCharacter(prev.personas, input, now, id);
      if (!result) return prev;
      return {
        ...prev, personas: result.personas,
        preferences: id ? prev.preferences : { ...prev.preferences, activeId: result.character.id },
      };
    });
  }

  function post(content: string, moodTag: string) {
    if (!active || !content.trim()) return;
    const createdAt = new Date().toISOString();
    setData(prev => {
      const ids = new Set(prev.statuses.map(s => s.id));
      let next = prev.statuses.length + 1;
      while (ids.has(String(next))) next++;
      const status: Status = {
        id: String(next), personaId: active.id, content: content.trim(), moodTag: moodTag.trim(),
        responseBoundary: 'No replies', visibility: 'Local only', createdAt,
      };
      return { ...prev, statuses: [status, ...prev.statuses] };
    });
  }

  return {
    personas, active, selectPersona, savePersona, statuses, post, themeId: preferences.themeId, setTheme,
    failed, retrySave: () => setRetry(value => value + 1),
  };
}

const LabContext = createContext<ReturnType<typeof useLabState> | null>(null);

export function LabProvider({ children, initial }: { children: ReactNode; initial: LabData }) {
  const lab = useLabState(initial, local);
  return <LabContext.Provider value={lab}>{children}</LabContext.Provider>;
}

export function useRestoreLab() {
  const [initial, setInitial] = useState<LabData>();
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState({ recover: false });
  useEffect(() => {
    let current = true;
    const load = attempt.recover ? local.recover : local.load;
    load().then(
      data => { if (current) setInitial(data); },
      reason => { if (current) setError(reason ?? new Error()); },
    );
    return () => { current = false; };
  }, [attempt]);
  return { initial, error, retry(recover = false) { setError(undefined); setAttempt({ recover }); } };
}

export function useLab() {
  const lab = useContext(LabContext);
  if (!lab) throw new Error('useLab requires LabProvider');
  return lab;
}
