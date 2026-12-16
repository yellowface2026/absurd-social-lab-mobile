import { Pressable, Text } from 'react-native';

import { useAuth } from '@/auth/provider';
import { Action, NavigationLink, Paragraph, Screen, Section } from '@/components/screen';
import { themes } from '@/theme';
import { useLabTheme } from '@/theme/provider';

export default function Settings() {
  const { account, configured, leaveGuest } = useAuth();
  const { theme, styles, setTheme } = useLabTheme();

  return <Screen title="Settings">
    {account ? <NavigationLink href="/account">Account settings</NavigationLink> : <Section>
      <Paragraph>Guest mode</Paragraph>
      {configured && <Action onPress={leaveGuest}>Exit guest mode</Action>}
    </Section>}
    <Paragraph>Choose a theme for this device.</Paragraph>
    {themes.map((option) => {
      const selected = theme.id === option.id;
      return <Pressable
        key={option.id}
        accessibilityRole="button"
        accessibilityLabel={option.label}
        accessibilityState={{ selected }}
        onPress={() => setTheme(option.id)}
        style={[styles.card, selected && styles.selectedCard]}
      >
        <Text style={styles.label}>{selected && '✓ '}{option.label}</Text>
      </Pressable>;
    })}
  </Screen>;
}
