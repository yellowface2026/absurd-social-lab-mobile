import { Directory, File, Paths } from 'expo-file-system';

const directory = new Directory(Paths.document, 'character-portraits');

export async function keepPortrait(uri: string, name: string) {
  directory.create({ idempotent: true, intermediates: true });
  await new File(uri).move(new File(directory, name));
}

export async function openPortrait(name: string) {
  return new File(directory, name).uri;
}

export async function deletePortrait(name: string) {
  const file = new File(directory, name);
  if (file.exists) file.delete();
}
