import { useAuth } from '@/auth/provider';
import { Logout } from '@/components/logout';
import { Paragraph, Screen, Section } from '@/components/screen';

export default function Account() {
  const { account } = useAuth();
  if (!account) return null;
  return <Screen title="Your account">
    <Section>
      <Paragraph>{account.email}</Paragraph>
      <Paragraph>{account.confirmed ? 'Email confirmed' : 'Email confirmation pending'}</Paragraph>
    </Section>
    <Paragraph>Your email is private. Characters, photos and dispatches are saved only on this device. Logging out keeps them here for your next login.</Paragraph>
    <Logout />
  </Screen>;
}
