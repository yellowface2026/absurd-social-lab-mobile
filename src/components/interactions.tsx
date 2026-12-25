import { Link } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';

import { NavigationLink } from '@/components/screen';
import { communityActor, type Heart } from '@/logic/interactions';
import { useLab } from '@/services/lab';
import { useLabTheme } from '@/theme/provider';

export function InteractionIdentity() {
  const { active } = useLab();
  const { styles } = useLabTheme();
  return <View>
    <Text style={styles.meta}>{communityActor(active)
      ? `Members can see your likes and replies as ${active?.name}.`
      : 'Choose a shared character to like or reply. You can still read conversations.'}</Text>
    <NavigationLink href="/personas">{active ? 'Change character' : 'Create a character'}</NavigationLink>
  </View>;
}

export function InteractionBar({ heart, inThread, busy }: { heart: Heart; inThread?: boolean; busy?: boolean }) {
  const { styles } = useLabTheme();
  const { active } = useLab();
  const { id, liked, likes, replies, canInteract, pending, failed } =
    useSyncExternalStore(heart.subscribe, heart.read, heart.read);
  const disabled = !canInteract || pending || !!busy;
  const label = replies === 1 ? '1 reply' : replies + ' replies';
  return <View>
    <View style={styles.controls}>
      <Pressable accessibilityRole="button" disabled={disabled}
        accessibilityState={{ selected: liked, disabled, busy: pending }}
        accessibilityLabel={`${canInteract ? (liked ? 'Unlike' : 'Like') + ' as ' + active?.name + '. ' : ''}${likes} likes`}
        style={[styles.interaction, disabled && styles.dim]} onPress={heart.toggle}>
        <Text style={styles.heart}>{liked ? '♥' : '♡'}</Text>
        <Text style={styles.label}>{likes}</Text>
      </Pressable>
      {inThread ? <Text style={styles.accent}>{label}</Text> :
        <Link href={{ pathname: '/conversation', params: { id } }} style={styles.link}>{label} →</Link>}
    </View>
    {failed && <Text accessibilityRole="alert" style={styles.meta}>
      Could not confirm your like. Check your connection and refresh before retrying.
    </Text>}
    {!canInteract && !!communityActor(active) && <Text style={styles.meta}>
      This character is unavailable. Reopen the app to check its visibility.
    </Text>}
  </View>;
}
