import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { PersonaForm } from '@/components/persona-form';
import { Action, Field, Screen } from '@/components/screen';
import { useLab } from '@/services/lab';
import { useLabTheme } from '@/theme/provider';

export default function Create() {
  const { active, personas, selectPersona, post, cloud } = useLab();
  const { styles } = useLabTheme();
  const [choosing, setChoosing] = useState(false);
  const [content, setContent] = useState('');
  const [mood, setMood] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!active) {
    return <Screen title="Who’s writing?">
      <Text style={styles.text}>Create a character to sign your first dispatch.</Text>
      <PersonaForm />
    </Screen>;
  }

  async function submit(publish = false) {
    if (busy || !content.trim()) return;
    setBusy(true);
    setError('');
    try {
      const result = await post(content, mood, publish);
      setContent('');
      setMood('');
      if (result === 'check-profile') {
        setError('Dispatch saved. Check its visibility under Characters before trying to publish again.');
      } else {
        router.dismissTo(result === 'private' ? '/personas' : '/feed');
      }
    } catch {
      setError('Could not confirm the save. Check your connection and Characters before retrying.');
    } finally {
      setBusy(false);
    }
  }

  return <Screen title="New dispatch">
    <View style={styles.card}>
      <Text style={styles.meta}>Writing as</Text>
      <Text style={styles.label}>{active.name}</Text>
      {personas.length > 1 && (
        <Text accessibilityRole="button" disabled={busy} accessibilityState={{ expanded: choosing }}
          style={styles.link} onPress={() => setChoosing(!choosing)}>
          {choosing ? 'Cancel' : 'Change character'}
        </Text>
      )}
      {choosing && personas.filter((p) => p.id !== active.id).map((persona) => (
        <Text key={persona.id} accessibilityRole="button" disabled={busy} style={styles.link}
          onPress={() => {
            selectPersona(persona.id);
            setChoosing(false);
          }}>Switch to {persona.name}</Text>
      ))}
    </View>
    <Field editable={!busy} label="Dispatch" placeholder="A thought from the lab…" multiline
      value={content} onChangeText={setContent} maxLength={500} />
    <Text style={styles.meta}>{content.length} / 500</Text>
    <Field editable={!busy} label="Mood (optional)" placeholder="Cautiously buoyant" value={mood} onChangeText={setMood} maxLength={40} />
    {!!error && <Text accessibilityRole="alert" style={styles.text}>{error}</Text>}
    {cloud ? <>
      {active.visibility === 'community'
        ? <Action onPress={() => submit(true)} disabled={busy || !content.trim()}>Publish to community</Action>
        : <Text style={styles.meta}>To publish, first share this character under Characters.</Text>}
      <Action onPress={() => submit()} disabled={busy || !content.trim()}>Save privately</Action>
    </> : <>
      <Action onPress={() => submit()} disabled={!content.trim()}>Add to feed</Action>
      <Text style={styles.meta}>Saved on this device. Nothing is published online.</Text>
    </>}
  </Screen>;
}
