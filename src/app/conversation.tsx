import { useLocalSearchParams } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { FlatList, Text, View } from 'react-native';

import { DispatchCard } from '@/components/dispatch-card';
import { InteractionBar, InteractionIdentity } from '@/components/interactions';
import { Portrait } from '@/components/portrait';
import { Action, Field, NavigationLink, Paragraph, Screen } from '@/components/screen';
import { useConversation } from '@/hooks/use-conversation';
import { communityActor, interactionsEnabled } from '@/logic/interactions';
import { useLab } from '@/services/lab';
import type { SocialRepository } from '@/services/social';
import { useLabTheme } from '@/theme/provider';

export default function Conversation() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { cloud, active } = useLab();
  if (!interactionsEnabled || !cloud || typeof id !== 'string') return null;
  const actor = communityActor(active);
  return <Thread key={id + ':' + actor} repo={cloud.repo} id={id} actor={actor} />;
}

function Thread({ repo, id, actor }: { repo: SocialRepository; id: string; actor?: string }) {
  const state = useConversation(repo, id, actor);
  if (!state.thread) return <Screen title={state.loading ? 'Loading conversation…' : 'Conversation unavailable'}>
    {!!state.message && <Paragraph>{state.message}</Paragraph>}
    {!state.loading && <Action onPress={state.refresh}>Retry</Action>}
    <NavigationLink href="/feed">Community dispatches</NavigationLink>
  </Screen>;
  return <Replies {...state} thread={state.thread} />;
}

type State = ReturnType<typeof useConversation>;
function Replies({ thread, loading, saving, message, draft, setDraft, save, refresh, more }:
  State & { thread: NonNullable<State['thread']> }) {
  const { styles } = useLabTheme();
  const { active, personas } = useLab();
  const [confirm, setConfirm] = useState<string>();
  const heart = thread.heart;
  const { pending, canInteract } = useSyncExternalStore(heart.subscribe, heart.read, heart.read);
  const busy = loading || saving || pending;
  return <FlatList
    contentContainerStyle={styles.screen}
    automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
    data={thread.items} refreshing={false} onRefresh={busy ? undefined : refresh}
    ListHeaderComponent={<View style={styles.profile}>
      <DispatchCard item={thread.post} author={thread.author}>
        <InteractionBar heart={heart} inThread busy={loading || saving} />
      </DispatchCard>
      {canInteract && active ? <View style={styles.field}>
        <Field label={'Reply as ' + active.name} placeholder="Join the conversation…" multiline
          style={styles.shortField} value={draft} onChangeText={setDraft} maxLength={500} editable={!saving} />
        <View style={styles.controls}>
          <Text style={styles.meta}>Community · {draft.length} / 500</Text>
          <Action disabled={busy || !draft.trim()} onPress={() => save()}>Post reply</Action>
        </View>
      </View> : <InteractionIdentity />}
      {!!message && <Text accessibilityRole="alert" style={styles.text}>{message}</Text>}
      <View style={styles.controls}>
        <Text accessibilityRole="header" style={styles.subtitle}>Replies</Text>
        <Text accessibilityRole="button" disabled={busy} style={styles.link} onPress={refresh}>Refresh</Text>
      </View>
    </View>}
    ListEmptyComponent={<Paragraph>No replies yet.</Paragraph>}
    renderItem={({ item }) => <View style={styles.reply}>
      <View style={styles.row}>
        <Portrait name={item.author.display_name} cloudPortrait={item.author.portrait_path ?? undefined} />
        <View style={styles.grow}>
          <Text style={styles.accent}>{item.author.display_name}</Text>
          <Text style={styles.meta}>{new Date(item.created_at).toLocaleString()}</Text>
        </View>
      </View>
      <Paragraph>{item.content}</Paragraph>
      {personas.some(persona => persona.id === item.character_id) && (confirm === item.id
        ? <View style={styles.controls}>
          <Action disabled={busy} onPress={() => save(item.id)}>Confirm deletion</Action>
          <Text accessibilityRole="button" style={styles.link} disabled={busy} onPress={() => setConfirm(undefined)}>Cancel</Text>
        </View>
        : <Text accessibilityRole="button" disabled={busy} style={styles.link}
            onPress={() => setConfirm(item.id)}>Delete reply</Text>)}
    </View>}
    ListFooterComponent={loading ? <Paragraph>Loading replies…</Paragraph>
      : thread.next ? <Action onPress={more} disabled={busy}>Load more replies</Action> : undefined}
  />;
}
