import { Text, View } from 'react-native';

import { Portrait } from '@/components/portrait';
import { Action, Paragraph } from '@/components/screen';
import { useLabTheme } from '@/theme/provider';
import type { Persona } from '@/types/models';

export function CharacterProfile({ character, onEdit }: { character: Persona; onEdit: () => void }) {
  const { styles } = useLabTheme();
  const details = [
    ['Species', character.species],
    ['Occupation', character.occupation],
    ['Special ability', character.ability],
    ['Weakness', character.weakness],
    ['Alignment', character.alignment],
    ['Current mission', character.mission],
    ['Personality', character.tags.join(' · ')],
  ].filter(([, value]) => value);

  return <>
    <Portrait cloudPortrait={character.cloudPortrait} photo={character.photo} name={character.name} large />
    <View style={styles.identity}>
      <Text style={styles.meta}>{character.estimatedDate ? 'First known on' : 'Created'} {new Date(character.createdAt).toLocaleDateString()}</Text>
      <Text accessibilityRole="header" style={styles.title}>{character.name}</Text>
      {!!character.description && <Paragraph>{character.description}</Paragraph>}
    </View>
    <Action onPress={onEdit}>Edit character</Action>
    {details.length > 0 && <View style={styles.card}>
      {details.map(([label, value]) => (
        <View key={label} style={styles.attribute}>
          <Text style={styles.attributeLabel}>{label}</Text>
          <Text style={[styles.text, styles.grow]}>{value}</Text>
        </View>
      ))}
    </View>}
    {!!character.backstory && <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.subtitle}>Backstory</Text>
      <Paragraph>{character.backstory}</Paragraph>
    </View>}
  </>;
}
