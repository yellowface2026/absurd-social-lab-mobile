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
    <Paragraph>Your email is private. Characters and dispatches are saved to your mobile account. Only content you share is visible to other members. Guest data stays on this device.</Paragraph>
    <Logout />
  </Screen>;
}
