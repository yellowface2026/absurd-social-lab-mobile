// Public profile fields only. Account credentials and preferences belong elsewhere.
export type CharacterInput = {
  name: string;
  photo?: string;
  description?: string;
  species?: string;
  occupation?: string;
  ability?: string;
  weakness?: string;
  alignment?: string;
  mission?: string;
  backstory?: string;
  tags?: string;
};

export type Persona = Omit<CharacterInput, 'tags'> & {
  id: string;
  createdAt: string;
  estimatedDate?: boolean;
  cloudPortrait?: string;
  visibility?: 'private' | 'community';
  species: string;
  currentForm: string;
  currentState: string;
  coreMood: string;
  catchphrase: string;
  description: string;
  tags: string[];
};

export type Status = {
  id: string;
  personaId: string;
  content: string;
  moodTag: string;
  responseBoundary: string;
  visibility: string;
  createdAt: string;
};
