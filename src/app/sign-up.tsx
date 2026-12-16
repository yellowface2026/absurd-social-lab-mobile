import { Input, NavigationLink, Paragraph, Screen } from '@/components/screen';

export default function SignUp() {
  return <Screen title="Sign up">
    <Paragraph>Sign up is not available yet. These fields are placeholders.</Paragraph>
    <Input placeholder="Email" keyboardType="email-address" autoCapitalize="none" accessibilityLabel="Email" />
    <Input placeholder="Password" secureTextEntry accessibilityLabel="Password" />
    <NavigationLink href="/login">Login</NavigationLink>
  </Screen>;
}
