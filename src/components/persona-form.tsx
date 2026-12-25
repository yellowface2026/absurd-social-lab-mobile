import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/provider';
import { Portrait } from '@/components/portrait';
import { Action, Field } from '@/components/screen';
import { nameTaken } from '@/logic/personas';
import { useLab } from '@/services/lab';
import { choosePortrait, releasePreview, storePortrait } from '@/services/photos';
import { useLabTheme } from '@/theme/provider';
import type { CharacterInput, Persona } from '@/types/models';

const fields = [
  ['description', 'Short introduction', 180],
  ['species', 'Species', 60],
  ['occupation', 'Occupation', 80],
  ['ability', 'Special ability', 120],
  ['weakness', 'Weakness', 120],
  ['alignment', 'Alignment', 80],
  ['mission', 'Current mission', 180],
  ['tags', 'Personality traits (comma-separated)', 120],
  ['backstory', 'Backstory', 1200],
] as const;

export function PersonaForm({ character, onSaved, onCancel }: {
  character?: Persona;
  onSaved?: () => void;
  onCancel?: () => void;
}) {
  const { scope } = useAuth();
  const { personas, savePersona, cloud } = useLab();
  const { styles } = useLabTheme();
  const [draft, setDraft] = useState<CharacterInput>(() => ({
    name: character?.name ?? '',
    photo: character?.photo,
    ...Object.fromEntries(fields.map(([key]) =>
      [key, key === 'tags' ? character?.tags.join(', ') ?? '' : character?.[key] ?? ''])),
  }));
  const [expanded, setExpanded] = useState(!!character);
  const duplicate = nameTaken(personas, draft.name, character?.id);

  const [preview, setPreview] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  useEffect(() => () => releasePreview(preview), [preview]);

  async function pick() {
    setBusy(true);
    setPhotoError('');
    try {
      const uri = await choosePortrait();
      if (uri) setPreview(uri);
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      const reason = code + ' ' + String(error);
      setPhotoError(/permission|denied|authorized/i.test(reason)
        ? 'Photo access was denied. Check device permissions and try again.'
        : 'Could not open this image. Try another photo.');
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (busy) return;
    setPreview(undefined);
    setDraft(prev => ({ ...prev, photo: undefined }));
    setPhotoError('');
  }

  async function submit() {
    if (busy) return;
    setPhotoError('');
    setBusy(true);
    try {
      const photo = preview ? await storePortrait(scope, preview) : draft.photo;
      await savePersona({ ...draft, photo }, character?.id);
      onSaved?.();
    } catch {
      setPhotoError(cloud ? 'Could not confirm the save. Check your connection and character name.'
        : 'Could not save your portrait. Check free space and try again.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <View style={styles.row}>
      <Portrait cloudPortrait={character?.cloudPortrait} name={draft.name} photo={draft.photo} preview={preview} />
      {!cloud && <View style={[styles.controls, styles.grow]}>
        <Text accessibilityRole="button" disabled={busy} style={styles.link} onPress={pick}>
          {draft.photo || preview ? 'Replace photo' : 'Choose photo'}
        </Text>
        {!!(draft.photo || preview) && <Text accessibilityRole="button" disabled={busy}
          style={styles.link} onPress={remove}>Remove photo</Text>}
      </View>}
    </View>
    {busy && <Text style={styles.meta}>{cloud ? 'Saving character…' : 'Preparing portrait…'}</Text>}
    {!!photoError && <Text accessibilityRole="alert" style={styles.meta}>{photoError}</Text>}
    <Field label="Character name" placeholder="Dr. Puddle" editable={!busy} value={draft.name} maxLength={48}
      onChangeText={name => setDraft(prev => ({ ...prev, name }))} />
    {duplicate && <Text style={styles.meta}>A character already uses that name.</Text>}
    <Text style={styles.meta}>Only the name is required. Everything else is up to you.</Text>
    {fields.map(([key, label, limit]) => (expanded || key === 'description') && (
      <Field key={key} label={label} editable={!busy} value={draft[key]} maxLength={limit}
        multiline={limit >= 120} style={limit >= 120 && limit < 1200 && styles.shortField}
        onChangeText={value => setDraft(prev => ({ ...prev, [key]: value }))} />
    ))}
    {!expanded && <Text accessibilityRole="button" style={styles.link}
      onPress={() => setExpanded(true)}>Add character details</Text>}
    <Action onPress={submit} disabled={busy || !draft.name.trim() || duplicate}>
      {character ? 'Save changes' : 'Create character'}
    </Action>
    {onCancel && <Action onPress={onCancel} disabled={busy}>Cancel</Action>}
    <Text style={styles.meta}>{cloud
      ? character?.visibility === 'community' ? 'Saved changes will be visible to members.' : 'Saved privately to your account.'
      : 'Characters and dispatches stay on this device.'}</Text>
  </>;
}
