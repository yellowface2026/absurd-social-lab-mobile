import { FlatList, Text, View } from 'react-native';

import { DispatchCard } from '@/components/dispatch-card';
import { NavigationLink, Paragraph } from '@/components/screen';
import { useLab } from '@/services/lab';
import { useLabTheme } from '@/theme/provider';

export default function Feed() {
  const { personas, statuses } = useLab();
  const { styles } = useLabTheme();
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
