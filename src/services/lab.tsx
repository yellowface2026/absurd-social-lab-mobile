import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { saveCharacter } from '@/logic/personas';
import { defaultTheme, themes, type ThemeId } from '@/theme';
import type { CharacterInput, Status } from '@/types/models';
import { useCloudLab } from './cloud-lab';
import { deletePortrait } from './portrait-files';
import { createLocalStore, type LabData, type LabRepository } from './storage';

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
    cloud: null, personas, active, selectPersona, savePersona, statuses, post, themeId: preferences.themeId, setTheme,
    failed, retrySave: () => setRetry(value => value + 1),
  };
}

type Lab = ReturnType<typeof useLabState> | NonNullable<ReturnType<typeof useCloudLab>['lab']>;
const LabContext = createContext<Lab | null>(null);

export function MemberLab({ children, fallback }: {
  children: ReactNode;
  fallback: (failed: boolean, retry: () => void) => ReactNode;
}) {
  const { lab, error, retry } = useCloudLab();
  if (!lab) return fallback(error, retry);
  return <LabContext.Provider value={lab}>{children}</LabContext.Provider>;
}

export function LabProvider({ children, initial, repository }: {
  children: ReactNode; initial: LabData; repository: LabRepository;
}) {
  const lab = useLabState(initial, repository);
  return <LabContext.Provider value={lab}>{children}</LabContext.Provider>;
}

// The keyed parent remounts this hook on every identity change. A pending
// write or portrait cleanup always retains the scope that created it.
export function useRestoreLab(scope: string) {
  const [local] = useState(() => createLocalStore(
    AsyncStorage, themes, defaultTheme, name => deletePortrait(scope, name), scope,
  ));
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
  }, [attempt, local]);
  return { initial, repository: local, error, retry(recover = false) { setError(undefined); setAttempt({ recover }); } };
}

export function useLab() {
  const lab = useContext(LabContext);
  if (!lab) throw new Error('useLab requires LabProvider');
  return lab;
}
