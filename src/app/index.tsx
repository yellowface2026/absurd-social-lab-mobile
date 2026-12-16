import { useAuth } from '@/auth/provider';
import { Action, NavigationLink, Paragraph, Screen, Section } from '@/components/screen';
import { displayName } from '@/constants/brand';

export default function Home() {
  const { access, enterGuest, configured } = useAuth();
  return <Screen title={displayName}>
    <Paragraph>Normal is optional.</Paragraph>
    {access.lab && <Section>
      <NavigationLink href="/feed">Feed</NavigationLink>
      <NavigationLink href="/personas">Characters</NavigationLink>
      <NavigationLink href="/create">Create</NavigationLink>
      <NavigationLink href="/settings">Settings</NavigationLink>
    </Section>}
    {access.auth && <Section>
      <Paragraph>{access.lab
        ? 'Guest mode. These characters stay on this device and are separate from accounts.'
        : 'Your guest characters stay on this device, separate from your account.'}</Paragraph>
      <NavigationLink href="/login">Log in</NavigationLink>
      <NavigationLink href="/sign-up">Sign up</NavigationLink>
      {!configured && <Paragraph>Account access is not configured in this build.</Paragraph>}
      {!access.lab && <Action onPress={enterGuest}>Continue as guest</Action>}
    </Section>}
  </Screen>;
}
