import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/auth/provider';
import { Logout } from '@/components/logout';
import { Action, Paragraph, Screen } from '@/components/screen';
import { interactionsEnabled } from '@/logic/interactions';
import { displayName } from '@/constants/brand';
import { LabProvider, MemberLab, useLab, useRestoreLab } from '@/services/lab';
import { CorruptData, UnsupportedVersion } from '@/services/storage';
import { defaultTheme, fonts } from '@/theme';
import { LabThemeProvider, useLabTheme } from '@/theme/provider';

export default function RootLayout() {
  return <AuthProvider>
    <LabThemeProvider id={defaultTheme} setTheme={() => {}}>
      <SessionGate />
    </LabThemeProvider>
  </AuthProvider>;
}

function SessionGate() {
  const { status, scope, access, retry } = useAuth();
  if (status === 'loading' || status === 'blocked') return <SafeAreaView>
    <Screen title={status === 'loading' ? 'Checking your session…' : 'Could not verify your session'}>
      {status === 'blocked' && <>
        <Paragraph>Check your connection and try again, or log out on this device. Your local characters will stay here.</Paragraph>
        <Action onPress={retry}>Retry</Action>
        <Logout />
      </>}
    </Screen>
  </SafeAreaView>;
  // Drop the previous navigation history, drafts and local state on every switch.
  if (access.account) return <MemberLab key={scope} fallback={(failed, onRetry) => (
    <SafeAreaView>
      <Screen title={failed ? 'Could not load your characters' : 'Opening the lab…'}>
        {failed && <>
          <Paragraph>Check your connection and try again. Your saved data is unchanged.</Paragraph>
          <Action onPress={onRetry}>Retry</Action>
          <Logout />
        </>}
      </Screen>
    </SafeAreaView>
  )}><RestoredApp /></MemberLab>;
  return access.lab ? <Collection key={scope} scope={scope} /> : <LabStack />;
}

function Collection({ scope }: { scope: string }) {
  const { account, leaveGuest } = useAuth();
  const { initial, error, retry, repository } = useRestoreLab(scope);
  if (!initial) return <SafeAreaView>
    <Screen title={error ? 'Could not open the lab' : 'Opening the lab…'}>
      {!!error && <>
        <Paragraph>{error instanceof UnsupportedVersion
          ? 'Your data needs a different version of the app. It has been left intact.'
          : 'Could not read local data. Try again before making changes.'}</Paragraph>
        <Action onPress={() => retry()}>Retry</Action>
        {error instanceof CorruptData &&
          <Action onPress={() => retry(true)}>Back up damaged data and start fresh</Action>}
        {account ? <Logout /> : <Action onPress={leaveGuest}>Exit guest mode</Action>}
      </>}
    </Screen>
  </SafeAreaView>;
  return <LabProvider initial={initial} repository={repository}><RestoredApp /></LabProvider>;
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
  const { access } = useAuth();
  const { theme: { colors, statusBar } } = useLabTheme();

  return <>
    <StatusBar style={statusBar} />
    <Stack screenOptions={{
      headerStyle: { backgroundColor: colors.header },
      headerTintColor: colors.headerText,
      headerTitleStyle: fonts.heading,
      contentStyle: { backgroundColor: colors.background },
    }}>
      <Stack.Screen name="index" options={{ title: displayName }} />
      <Stack.Protected guard={access.lab}>
        <Stack.Screen name="feed" options={{ title: 'Feed' }} />
        <Stack.Screen name="personas" options={{ title: 'Characters' }} />
        <Stack.Screen name="create" options={{ title: 'Create' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      </Stack.Protected>
      <Stack.Protected guard={access.account && interactionsEnabled}>
        <Stack.Screen name="conversation" options={{ title: 'Conversation' }} />
      </Stack.Protected>
      <Stack.Protected guard={access.account}>
        <Stack.Screen name="account" options={{ title: 'Account settings' }} />
      </Stack.Protected>
      <Stack.Protected guard={access.auth}>
        <Stack.Screen name="login" options={{ title: 'Log in' }} />
        <Stack.Protected guard={false}>
          <Stack.Screen name="sign-up" options={{ title: 'Sign up' }} />
        </Stack.Protected>
        <Stack.Screen name="auth/confirm" options={{ title: 'Email confirmation' }} />
      </Stack.Protected>
    </Stack>
  </>;
}
