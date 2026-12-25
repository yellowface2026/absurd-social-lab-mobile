import { useState } from 'react';
import { Text } from 'react-native';

import { Action } from '@/components/screen';
import { interactionsEnabled } from '@/logic/interactions';
import { useLab } from '@/services/lab';
import { useLabTheme } from '@/theme/provider';
import type { Persona, Status } from '@/types/models';

export function Visibility({ character, post, onChanged }: {
  character: Persona; post?: Status; onChanged?: () => void;
}) {
  const { cloud } = useLab();
  const { styles } = useLabTheme();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!cloud) return null;
  const shared = (post ?? character).visibility === 'community';
  const hidden = character.visibility === 'private';
  const message = post
    ? shared ? hidden ? 'Hidden with this character' : 'Community' : 'Private'
    : shared ? 'Members can see this character. Making it private also hides its dispatches.'
      : 'Private. Sharing reveals this profile, its photo and any previously published dispatches to members.';
  const notice = !interactionsEnabled ? '' : post
    ? shared ? ' Its likes and replies will also be hidden when private.' : ' Publishing restores visible likes and replies.'
    : shared ? ' Its likes and replies will also be hidden.' : ' Sharing restores its community likes and replies.';
  const label = shared ? post ? 'Make dispatch private' : 'Make character private'
    : post ? 'Publish to community' : 'Share character with community';
  return <>
    <Text style={styles.meta}>{message}{notice}</Text>
    {(!post || !hidden || shared) && <Action disabled={busy} onPress={async () => {
      if (busy) return;
      setBusy(true);
      setFailed(false);
      try {
        const value = shared ? 'private' : 'community';
        if (post) await cloud.setPostVisibility(post.id, value);
        else await cloud.setCharacterVisibility(character.id, value);
        onChanged?.();
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    }}>{busy ? 'Saving…' : label}</Action>}
    {failed && <Text accessibilityRole="alert" style={styles.text}>Could not confirm visibility. Check your connection and reopen the app to review the latest changes.</Text>}
  </>;
}
