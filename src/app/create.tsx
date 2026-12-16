import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { PersonaForm } from '@/components/persona-form';
import { Action, Field, Screen } from '@/components/screen';
import { useLab } from '@/services/lab';
import { useLabTheme } from '@/theme/provider';

export default function Create() {
  const { active, personas, selectPersona, post } = useLab();
  const { styles } = useLabTheme();
  const [choosing, setChoosing] = useState(false);
  const [content, setContent] = useState('');
  const [mood, setMood] = useState('');

  if (!active) {
    return <Screen title="Who’s writing?">
      <Text style={styles.text}>Create a character to sign your first dispatch.</Text>
      <PersonaForm />
    </Screen>;
  }

  function submit() {
    post(content, mood);
    setContent('');
    setMood('');
    router.dismissTo('/feed');
  }

  return <Screen title="New dispatch">
    <View style={styles.card}>
      <Text style={styles.meta}>Writing as</Text>
      <Text style={styles.label}>{active.name}</Text>
      {personas.length > 1 && (
        <Text accessibilityRole="button" accessibilityState={{ expanded: choosing }}
          style={styles.link} onPress={() => setChoosing(!choosing)}>
          {choosing ? 'Cancel' : 'Change character'}
        </Text>
      )}
      {choosing && personas.filter((p) => p.id !== active.id).map((persona) => (
        <Text key={persona.id} accessibilityRole="button" style={styles.link}
          onPress={() => {
            selectPersona(persona.id);
            setChoosing(false);
          }}>Switch to {persona.name}</Text>
      ))}
    </View>
    <Field label="Dispatch" placeholder="A thought from the lab…" multiline
      value={content} onChangeText={setContent} maxLength={500} />
    <Text style={styles.meta}>{content.length} / 500</Text>
    <Field label="Mood (optional)" placeholder="Cautiously buoyant" value={mood} onChangeText={setMood} maxLength={40} />
    <Action onPress={submit} disabled={!content.trim()}>Add to feed</Action>
    <Text style={styles.meta}>Saved on this device. Nothing is published online.</Text>
  </Screen>;
}
