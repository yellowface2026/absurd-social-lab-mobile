import { FlatList, Text, View } from 'react-native';

import { DispatchCard } from '@/components/dispatch-card';
import { Action, NavigationLink, Paragraph } from '@/components/screen';
import { useCommunityFeed } from '@/hooks/use-dispatch-pages';
import type { SocialRepository } from '@/services/social';
import { useLab } from '@/services/lab';
import { useLabTheme } from '@/theme/provider';

export default function Feed() {
  const { personas, statuses, cloud } = useLab();
  const { styles } = useLabTheme();
  if (cloud) return <CommunityFeed repo={cloud.repo} />;
  const authors = new Map(personas.map((persona) => [persona.id, persona]));

  return <FlatList
    contentContainerStyle={styles.screen}
    data={statuses}
    ListHeaderComponent={
      <View>
        <Text style={styles.title}>Lab dispatches</Text>
        <NavigationLink href="/create">Write a dispatch</NavigationLink>
        <Text style={styles.meta}>Dispatches are saved on this device.</Text>
      </View>
    }
    ListEmptyComponent={<Paragraph>The lab is quiet. What have you observed?</Paragraph>}
    renderItem={({ item }) => <DispatchCard item={item} author={authors.get(item.personaId)} />}
  />;
}

function CommunityFeed({ repo }: { repo: SocialRepository }) {
  const { styles } = useLabTheme();
  const { items, status, next, more, refresh } = useCommunityFeed(repo);
  const loading = status === 'loading';
  return <FlatList
    contentContainerStyle={styles.screen}
    data={items}
    onRefresh={refresh}
    refreshing={loading && !next}
    ListHeaderComponent={
      <View>
        <Text style={styles.title}>Community dispatches</Text>
        <NavigationLink href="/create">Write a dispatch</NavigationLink>
        <Text accessibilityRole="button" disabled={loading} onPress={refresh} style={styles.link}>Refresh</Text>
      </View>
    }
    ListEmptyComponent={status === 'ready' && !next
      ? <Paragraph>The lab is quiet. What have you observed?</Paragraph> : undefined}
    renderItem={({ item }) => <DispatchCard item={item.post} author={item.author} />}
    ListFooterComponent={loading ? <Paragraph>Loading dispatches…</Paragraph>
      : status === 'failed' ? <Action onPress={more}>Check your connection. Retry loading dispatches</Action>
        : next ? <Action onPress={more}>Load older dispatches</Action> : undefined}
  />;
}
