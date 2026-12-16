import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';

import { keepPortrait } from './portrait-files';

export function releasePreview(uri?: string) {
  if (uri?.startsWith('blob:')) URL.revokeObjectURL(uri);
}

export async function choosePortrait() {
  // The system picker grants access to the chosen image without full library access.
  const result = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (result.canceled) return;
  const { uri, width, height } = result.assets[0];
  const limit = 1024;
  try {
    const context = ImageManipulator.manipulate(uri, { maxWidth: limit, maxHeight: limit });
    if (Math.max(width, height) > limit) {
      context.resize(width >= height ? { width: limit } : { height: limit });
    }
    const image = await context.renderAsync();
    const preview = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
    return preview.uri;
  } finally {
    releasePreview(uri);
  }
}

export async function storePortrait(scope: string, uri: string) {
  // Unique names also invalidate image caches after a replacement.
  const name = Date.now() + '-' + Math.random().toString(36).slice(2) + '.jpg';
  await keepPortrait(scope, uri, name);
  return name;
}
