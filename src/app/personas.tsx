import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { CloudPhoto } from '@/components/cloud-photo';
import { CharacterProfile } from '@/components/character-profile';
import { DispatchCard } from '@/components/dispatch-card';
import { PersonaForm } from '@/components/persona-form';
import { Portrait } from '@/components/portrait';
import { Action, NavigationLink, Paragraph, Screen } from '@/components/screen';
import { Visibility } from '@/components/visibility';
import { useCharacterPosts } from '@/hooks/use-dispatch-pages';
import { cloudPortraitsEnabled } from '@/services/cloud-portraits';
import { useLab } from '@/services/lab';
import { useLabTheme } from '@/theme/provider';

export default function Personas() {
  const { personas, active, selectPersona, statuses, cloud } = useLab();
  const { styles } = useLabTheme();
  const [mode, setMode] = useState<'profile' | 'switch' | 'add' | 'edit'>('profile');
  const history = useCharacterPosts(cloud?.repo, active?.id);
  const close = () => setMode('profile');

  if (!active || mode === 'add' || mode === 'edit') {
    const editing = mode === 'edit';
    return <Screen title={editing ? 'Edit character' : active ? 'New character' : 'Create your first character'}>
      <PersonaForm character={editing ? active : undefined} onSaved={close} onCancel={active && close} />
    </Screen>;
  }

  return <FlatList
    key={active.id}
    contentContainerStyle={styles.screen}
    data={cloud ? history.posts : statuses.filter(s => s.personaId === active.id)}
    ListHeaderComponent={
      <View style={styles.profile}>
        <View style={styles.controls}>
          {personas.length > 1 && <Text accessibilityRole="button" accessibilityState={{ expanded: mode === 'switch' }}
            style={styles.link} onPress={() => setMode(mode === 'switch' ? 'profile' : 'switch')}>
            {mode === 'switch' ? 'Cancel' : 'Switch character'}
          </Text>}
          <Text accessibilityRole="button" style={styles.link} onPress={() => setMode('add')}>Add character</Text>
        </View>
        {mode === 'switch' && personas.map(character => (
          <Pressable key={character.id} accessibilityRole="button"
            accessibilityState={{ selected: active.id === character.id }}
            style={[styles.card, styles.row, active.id === character.id && styles.selectedCard]}
            onPress={() => { selectPersona(character.id); close(); }}>
            <Portrait cloudPortrait={character.cloudPortrait} photo={character.photo} name={character.name} />
            <Text style={[styles.label, styles.grow]}>{character.name}</Text>
            {active.id === character.id && <Text style={styles.meta}>Active</Text>}
          </Pressable>
        ))}
        <CharacterProfile character={active} onEdit={() => setMode('edit')} />
        {cloud && cloudPortraitsEnabled && <CloudPhoto character={active} />}
        {cloud && <Visibility character={active} />}
        <View style={styles.controls}>
          <Text accessibilityRole="header" style={styles.subtitle}>Dispatches</Text>
          <NavigationLink href="/create">Write a dispatch</NavigationLink>
        </View>
      </View>
    }
    ListEmptyComponent={cloud && history.status !== 'ready'
      ? history.status === 'failed' ? <Action onPress={history.refresh}>Check your connection. Retry loading dispatches</Action>
        : <Paragraph>Loading dispatches…</Paragraph>
      : <Paragraph>No dispatches from this character yet.</Paragraph>}
    ListFooterComponent={cloud && history.next
      ? <Action onPress={history.more} disabled={history.status === 'loading'}>
        {history.status === 'failed' ? 'Could not load older dispatches. Retry' : 'Load older dispatches'}
      </Action> : undefined}
    renderItem={({ item }) => <View style={styles.section}>
      <DispatchCard item={item} />
      {cloud && <Visibility character={active} post={item} onChanged={history.refresh} />}
    </View>}
  />;
}
