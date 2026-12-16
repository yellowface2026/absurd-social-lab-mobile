import { Link } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { useLabTheme } from '@/theme/provider';

export function Screen({ title, children }: { title: string; children: ReactNode }) {
  const { styles } = useLabTheme();
  return <ScrollView contentContainerStyle={styles.screen} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
    <Text style={styles.title}>{title}</Text>{children}
  </ScrollView>;
}

export function Paragraph({ children }: { children: ReactNode }) {
  const { styles } = useLabTheme();
  return <Text style={styles.text}>{children}</Text>;
}

export function Input({ style, ...props }: ComponentProps<typeof TextInput>) {
  const { styles, theme } = useLabTheme();
  return <TextInput
    placeholderTextColor={theme.colors.muted}
    style={[styles.input, props.multiline && styles.multiline, style]}
    {...props}
  />;
}

export function Field({ label, ...props }: ComponentProps<typeof TextInput> & { label: string }) {
  const { styles } = useLabTheme();
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <Input accessibilityLabel={label} {...props} />
  </View>;
}

export function Action({ children, onPress, disabled = false }: {
  children: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { styles } = useLabTheme();
  return <Pressable
    accessibilityRole="button"
    disabled={disabled}
    accessibilityState={{ disabled }}
    onPress={onPress}
    style={({ pressed }) => [styles.action, (pressed || disabled) && styles.dim]}
  >
    <Text style={styles.actionText}>{children}</Text>
  </Pressable>;
}

export function NavigationLink({ href, children }: { href: ComponentProps<typeof Link>['href']; children: string }) {
  const { styles } = useLabTheme();
  return <Link href={href} style={styles.link}>{children} →</Link>;
}

export function Section({ children }: { children: ReactNode }) {
  const { styles } = useLabTheme();
  return <View style={styles.section}>{children}</View>;
}
