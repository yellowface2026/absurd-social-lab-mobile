import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Action, Paragraph, Screen } from '@/components/screen';
import { CorruptData, UnsupportedVersion } from '@/services/storage';
import { LabProvider, useLab, useRestoreLab } from '@/services/lab';
import { defaultTheme, fonts } from '@/theme';
import { LabThemeProvider, useLabTheme } from '@/theme/provider';

export default function RootLayout() {
  const { initial, error, retry } = useRestoreLab();
  if (!initial) return <LabThemeProvider id={defaultTheme} setTheme={() => {}}>
    <SafeAreaView>
      <Screen title={error ? 'Could not open the lab' : 'Opening the lab…'}>
        {!!error && <>
          <Paragraph>{error instanceof UnsupportedVersion
            ? 'Your data needs a different version of the app. It has been left intact.'
            : 'Could not read local data. Try again before making changes.'}</Paragraph>
          <Action onPress={() => retry()}>Retry</Action>
          {error instanceof CorruptData &&
            <Action onPress={() => retry(true)}>Back up damaged data and start fresh</Action>}
        </>}
      </Screen>
    </SafeAreaView>
  </LabThemeProvider>;
  return <LabProvider initial={initial}><RestoredApp /></LabProvider>;
}

function RestoredApp() {
  const { themeId, setTheme, failed, retrySave } = useLab();
  return <LabThemeProvider id={themeId} setTheme={setTheme}>
    <LabStack />
    {failed && <SafeAreaView edges={['bottom']}>
      <Action onPress={retrySave}>Changes not saved. Tap to retry</Action>
    </SafeAreaView>}
  </LabThemeProvider>;
}

function LabStack() {
  const { theme: { colors, statusBar } } = useLabTheme();

  return <>
    <StatusBar style={statusBar} />
    <Stack screenOptions={{
      headerStyle: { backgroundColor: colors.header },
      headerTintColor: colors.headerText,
      headerTitleStyle: fonts.heading,
      contentStyle: { backgroundColor: colors.background },
    }}>
      <Stack.Screen name="index" options={{ title: 'Absurd Social Lab' }} />
      <Stack.Screen name="feed" options={{ title: 'Feed' }} />
      <Stack.Screen name="personas" options={{ title: 'Characters' }} />
      <Stack.Screen name="create" options={{ title: 'Create' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      <Stack.Screen name="login" options={{ title: 'Login' }} />
      <Stack.Screen name="sign-up" options={{ title: 'Sign up' }} />
    </Stack>
  </>;
}
