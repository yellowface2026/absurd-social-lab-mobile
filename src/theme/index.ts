import { StyleSheet } from 'react-native';

export const themes = [
  {
    id: 'sunflower-yellow',
    label: 'Sunflower Yellow',
    statusBar: 'dark',
    colors: {
      background: '#fffae8', card: '#fff2bd', input: '#ffffff', border: '#90815c',
      text: '#292310', muted: '#665a3e', accent: '#795000',
      header: '#ffda45', headerText: '#292310', button: '#ffcf24', buttonText: '#292310',
    },
  },
  {
    id: 'black-and-white',
    label: 'Black and White',
    statusBar: 'light',
    colors: {
      background: '#ffffff', card: '#f1f1f1', input: '#ffffff', border: '#767676',
      text: '#000000', muted: '#555555', accent: '#000000',
      header: '#000000', headerText: '#ffffff', button: '#000000', buttonText: '#ffffff',
    },
  },
  {
    id: 'jungle-green',
    label: 'Jungle Green',
    statusBar: 'light',
    colors: {
      background: '#eff8f1', card: '#d9efdf', input: '#ffffff', border: '#59816b',
      text: '#102d22', muted: '#405f51', accent: '#09633f',
      header: '#104a35', headerText: '#ffffff', button: '#126343', buttonText: '#ffffff',
    },
  },
] as const;

export type Theme = (typeof themes)[number];
export type ThemeId = Theme['id'];
export const defaultTheme: ThemeId = 'sunflower-yellow';

// Leave fontFamily undefined to use the platform's system font.
export const fonts = {
  heading: { fontFamily: undefined },
  body: { fontFamily: undefined },
  button: { fontFamily: undefined, fontSize: 16, fontWeight: '700' },
} as const;

export function createStyles(colors: Theme['colors']) {
  return StyleSheet.create({
    screen: { flexGrow: 1, width: '100%', maxWidth: 640, alignSelf: 'center', padding: 24, paddingBottom: 48, gap: 16, backgroundColor: colors.background },
    card: { backgroundColor: colors.card, padding: 16, borderRadius: 12, gap: 8 },
    selectedCard: { borderWidth: 1, borderColor: colors.accent },
    section: { gap: 8, paddingVertical: 8 },

    profile: { gap: 16 },
    identity: { gap: 6 },
    row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center' },
    grow: { flex: 1, minWidth: 0 },
    attribute: { flexDirection: 'row', gap: 12, paddingVertical: 4 },
    attributeLabel: { ...fonts.body, width: '36%', fontSize: 14, lineHeight: 24, color: colors.accent, fontWeight: '600' },
    subtitle: { ...fonts.heading, color: colors.text, fontSize: 21, fontWeight: '700' },
    photo: { width: '100%', height: '100%' },
    portrait: { backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    largePortrait: { width: '100%', maxWidth: 352, alignSelf: 'center', aspectRatio: 1, borderRadius: 16 },
    avatar: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.background },
    monogram: { ...fonts.heading, color: colors.accent, fontSize: 76, fontWeight: '700' },
    shortField: { minHeight: 76 },

    title: { ...fonts.heading, color: colors.text, fontSize: 28, fontWeight: '700' },
    text: { ...fonts.body, color: colors.text, fontSize: 16, lineHeight: 24 },
    label: { ...fonts.body, color: colors.text, fontWeight: '600', fontSize: 16 },
    meta: { ...fonts.body, color: colors.muted, fontSize: 14, lineHeight: 20 },
    accent: { ...fonts.body, color: colors.accent, fontWeight: '600', fontSize: 15 },
    link: { ...fonts.body, color: colors.accent, fontSize: 17, paddingVertical: 12 },

    interaction: { minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
    heart: { fontSize: 28, color: colors.accent },
    reply: { paddingVertical: 12, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, gap: 6 },
    field: { gap: 8 },
    input: { ...fonts.body, color: colors.text, backgroundColor: colors.input, borderColor: colors.border, borderWidth: 1, borderRadius: 6, padding: 12, fontSize: 16 },
    multiline: { minHeight: 144, textAlignVertical: 'top' },

    action: { backgroundColor: colors.button, padding: 14, borderRadius: 10, alignItems: 'center' },
    actionText: { ...fonts.button, color: colors.buttonText },
    dim: { opacity: 0.5 },
  });
}
