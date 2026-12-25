import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { PortraitError } from '@/services/cloud-portraits';
import { useLab } from '@/services/lab';
import { choosePortrait, releasePreview } from '@/services/photos';
import { useLabTheme } from '@/theme/provider';
import type { Persona } from '@/types/models';
import { Portrait } from './portrait';
import { Action } from './screen';

// A photo is a separate, explicit action on an already saved character.
// Neither creating a profile nor editing its text can send a local file.
export function CloudPhoto({ character }: { character: Persona }) {
  const { cloud } = useLab();
  const { styles } = useLabTheme();
  const [preview, setPreview] = useState<string>();
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => releasePreview(preview), [preview]);

  function cancel() {
    setPreview(undefined);
    setRemoving(false);
    setError('');
  }

  async function pick() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      setPreview(await choosePortrait());
    } catch {
      setError('Could not open this photo. Check gallery access or choose another image.');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (busy || !cloud || (!preview && !removing)) return;
    setBusy(true);
    setError('');
    try {
      await cloud.changePortrait(character, preview ?? null);
      cancel();
    } catch (reason) {
      setError(reason instanceof PortraitError ? reason.message :
        'Could not confirm the photo change. Check your connection and reopen the app before retrying.');
    } finally {
      setBusy(false);
    }
  }

  const shared = character.visibility === 'community';
  return <View style={styles.section}>
    {preview || removing ? <>
      {preview && <Portrait preview={preview} name={character.name} large />}
      <Text style={styles.meta}>{removing
        ? 'Remove this photo from the profile and all dispatches? Your gallery copy stays on this device.'
        : shared ? 'Upload this photo to your shared character? Members will see it on the profile and dispatches.'
          : 'Upload this photo to your account? Only you can see it until you share this character.'}</Text>
      <Action disabled={busy} onPress={confirm}>{removing ? 'Confirm removal' : 'Upload this photo'}</Action>
      <Action disabled={busy} onPress={cancel}>Cancel</Action>
    </> : <View style={styles.controls}>
      <Text accessibilityRole="button" disabled={busy} style={styles.link} onPress={pick}>
        {character.cloudPortrait ? 'Replace photo' : 'Choose photo'}
      </Text>
      {character.cloudPortrait && <Text accessibilityRole="button" disabled={busy} style={styles.link}
        onPress={() => { setError(''); setRemoving(true); }}>Remove photo</Text>}
    </View>}
    {busy && <Text style={styles.meta}>Processing photo…</Text>}
    {!!error && <Text accessibilityRole="alert" style={styles.text}>{error}</Text>}
  </View>;
}
