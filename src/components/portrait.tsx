import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/provider';
import { releasePreview } from '@/services/photos';
import { openPortrait } from '@/services/portrait-files';
import { useLabTheme } from '@/theme/provider';

type Props = { name: string; photo?: string; preview?: string; large?: boolean };

export function Portrait({ name, photo, preview, large = false }: Props) {
  const { scope } = useAuth();
  const { styles } = useLabTheme();
  const [stored, setStored] = useState<{ file: string; uri: string }>();
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (!photo || preview) return;
    let active = true;
    let opened: string | undefined;
    openPortrait(scope, photo).then(uri => {
      if (!active) return releasePreview(uri);
      opened = uri;
      setStored({ file: photo, uri });
    }).catch(() => {});
    return () => { active = false; releasePreview(opened); };
  }, [scope, photo, preview]);

  const uri = preview ?? (stored?.file === photo ? stored?.uri : undefined);
  return <View style={[styles.portrait, large ? styles.largePortrait : styles.avatar]}>
    {uri && failed !== uri
      ? <Image accessibilityLabel={name + ' portrait'} style={styles.photo} source={uri}
          contentFit={large ? 'contain' : 'cover'} recyclingKey={uri} onError={() => setFailed(uri)} />
      : <Text style={large ? styles.monogram : styles.label}>{Array.from(name.trim())[0]?.toUpperCase() || '?'}</Text>}
  </View>;
}
