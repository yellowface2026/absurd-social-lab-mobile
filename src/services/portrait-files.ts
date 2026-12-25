import { Directory, File, Paths } from 'expo-file-system';

import { collectionPaths } from './storage';

const directory = (scope: string) => new Directory(Paths.document, collectionPaths(scope).portraits);

export async function keepPortrait(scope: string, uri: string, name: string) {
  const folder = directory(scope);
  folder.create({ idempotent: true, intermediates: true });
  await new File(uri).move(new File(folder, name));
}

export async function openPortrait(scope: string, name: string) {
  return new File(directory(scope), name).uri;
}

export async function deletePortrait(scope: string, name: string) {
  const file = new File(directory(scope), name);
  if (file.exists) file.delete();
}

export async function readPreview(uri: string) {
  return new File(uri).arrayBuffer();
}
