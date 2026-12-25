import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { Portrait } from '@/components/portrait';
import { Paragraph } from '@/components/screen';
import { useLabTheme } from '@/theme/provider';
import type { Persona, Status } from '@/types/models';

export function DispatchCard({ item, author, children }: { item: Status; author?: Persona; children?: ReactNode }) {
  const { styles } = useLabTheme();
  return <View style={styles.card}>
    <View style={styles.row}>
      {author && <Portrait cloudPortrait={author.cloudPortrait} photo={author.photo} name={author.name} />}
      <View style={styles.grow}>
        {author && <Text style={styles.accent}>{author.name}</Text>}
        <Text style={styles.meta}>{new Date(item.createdAt).toLocaleString()}</Text>
      </View>
    </View>
    <Paragraph>{item.content}</Paragraph>
    {!!item.moodTag && <Text style={styles.meta}>Mood · {item.moodTag}</Text>}
    {children}
  </View>;
}
