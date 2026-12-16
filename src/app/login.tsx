import { Input, NavigationLink, Paragraph, Screen } from '@/components/screen';

export default function Login() {
  return <Screen title="Login">
    <Paragraph>Authentication is not available yet. These fields are placeholders.</Paragraph>
    <Input placeholder="Email" keyboardType="email-address" autoCapitalize="none" accessibilityLabel="Email" />
    <Input placeholder="Password" secureTextEntry accessibilityLabel="Password" />
    <NavigationLink href="/sign-up">Sign up</NavigationLink>
  </Screen>;
}
