import type { CharacterInput, Persona } from '../types/models';

/** Pure helpers adapted from the website; storage is intentionally separate. */
export function createPersonaId(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'untitled-persona';
}

export function parsePersonaTags(input: string): string[] {
  return input.split(',').map((tag) => tag.trim()).filter(Boolean);
}

export function nameTaken(personas: Persona[], name: string, exceptId?: string) {
  return personas.some(p => p.id !== exceptId && p.name.trim().toLowerCase() === name.trim().toLowerCase());
}

export function saveCharacter(personas: Persona[], input: CharacterInput, now: string, id?: string) {
  const name = input.name.trim();
  if (!name || nameTaken(personas, name, id)) return;
  const fields = {
    name, photo: input.photo, species: input.species?.trim() ?? '', description: input.description?.trim() ?? '',
    tags: parsePersonaTags(input.tags ?? ''), occupation: input.occupation?.trim() ?? '',
    ability: input.ability?.trim() ?? '', weakness: input.weakness?.trim() ?? '',
    alignment: input.alignment?.trim() ?? '', mission: input.mission?.trim() ?? '',
    backstory: input.backstory?.trim() ?? '',
  };
  if (id) {
    const original = personas.find(p => p.id === id);
    if (!original) return;
    const updated = { ...original, ...fields };
    return { character: updated, personas: personas.map(p => p.id === id ? updated : p) };
  }
  const slug = createPersonaId(name);
  const ids = new Set(personas.map(p => p.id));
  let newId = slug;
  for (let suffix = 2; ids.has(newId); suffix++) newId = slug + '-' + suffix;
  const character: Persona = {
    ...fields, id: newId, createdAt: now, currentForm: '', currentState: '', coreMood: '', catchphrase: '',
  };
  return { character, personas: [character, ...personas] };
}
