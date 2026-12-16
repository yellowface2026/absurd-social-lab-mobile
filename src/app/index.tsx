import { NavigationLink, Paragraph, Screen, Section } from '@/components/screen';

export default function Home() {
  return <Screen title="Absurd Social Lab">
    <Paragraph>A place for characters, observation, and legally questionable amounts of nonsense.</Paragraph>
    <Section>
      <NavigationLink href="/feed">Feed</NavigationLink>
      <NavigationLink href="/personas">Characters</NavigationLink>
      <NavigationLink href="/create">Create</NavigationLink>
      <NavigationLink href="/settings">Settings</NavigationLink>
      <NavigationLink href="/login">Login</NavigationLink>
      <NavigationLink href="/sign-up">Sign up</NavigationLink>
    </Section>
  </Screen>;
}
