import Constants from 'expo-constants';

// app.json owns the display name. Slug, URL scheme and storage keys stay stable.
export const displayName = Constants.expoConfig?.name ?? 'The Lab';
