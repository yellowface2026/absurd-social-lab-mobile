import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAuth } from '@/auth/provider';
import { useLab } from '@/services/lab';
import { releasePreview } from '@/services/photos';
import { openPortrait } from '@/services/portrait-files';
import { useLabTheme } from '@/theme/provider';

type Props = { name: string; photo?: string; cloudPortrait?: string; preview?: string; large?: boolean };

export function Portrait({ name, photo, cloudPortrait, preview, large = false }: Props) {
  const { scope } = useAuth();
  const { cloud } = useLab();
  const read = cloud?.readPortrait;
  const file = read ? cloudPortrait : photo;
  const { styles } = useLabTheme();
  const [stored, setStored] = useState<{ file: string; uri: string }>();
  const [unavailable, setUnavailable] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (!file || preview) return;
    let active = true;
    let opened: string | undefined;
    (read ? read(file) : openPortrait(scope, file)).then(uri => {
      if (!active) return releasePreview(uri);
      opened = uri;
      setStored({ file, uri });
      setUnavailable(undefined);
    }).catch(() => { if (active && read) setUnavailable(file); });
    return () => { active = false; releasePreview(opened); };
  }, [scope, file, read, preview, retry]);

  const uri = preview ?? (stored?.file === file ? stored?.uri : undefined);
  const showError = large && read && file && !preview && (unavailable === file || failed === uri && !!uri);
  return <>
    <View style={[styles.portrait, large ? styles.largePortrait : styles.avatar]}>
      {uri && failed !== uri
        ? <Image cachePolicy={read ? 'none' : undefined} accessibilityLabel={name + ' portrait'} style={styles.photo} source={uri}
            contentFit={large ? 'contain' : 'cover'} recyclingKey={preview ?? file} onError={() => setFailed(uri)} />
        : <Text style={large ? styles.monogram : styles.label}>{Array.from(name.trim())[0]?.toUpperCase() || '?'}</Text>}
    </View>
    {showError && <Text accessibilityRole="button" style={styles.link}
      onPress={() => { setFailed(undefined); setRetry(n => n + 1); }}>
      Photo unavailable. Check your connection and retry
    </Text>}
  </>;
}
