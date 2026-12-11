import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { SHAPES, type ShapeId } from '@/lib/performance';
import type { Difficulty } from '@/lib/scoring';
import { useSession } from './sessionStore';

// A turma da festa: cada pessoa entra uma vez (nome, forma, dificuldade, mic) e depois só é
// tocada na hora de montar a rodada. Persistida neste navegador.

export interface Person {
  id: string;
  name: string;
  shape: ShapeId;
  difficulty: Difficulty;
  mic: number;
}

export const NAME_MAX = 16;

interface Roster {
  people: Person[];
  add: (name: string) => Person;
  update: (id: string, patch: Partial<Omit<Person, 'id'>>) => void;
  remove: (id: string) => void;
}

/** Forma menos usada na turma, na ordem da lista. */
const nextShape = (people: Person[]) => {
  const used = (s: ShapeId) => people.filter((p) => p.shape === s).length;
  return [...SHAPES].sort((a, b) => used(a) - used(b))[0]!;
};

const make = (name: string, people: Person[]): Person => ({
  id: crypto.randomUUID(),
  name: name.trim().slice(0, NAME_MAX),
  shape: nextShape(people),
  difficulty: 'easy',
  mic: 0,
});

// Turma inicial: quem já estava no formulário antigo (v3) vira gente da turma.
const seed = () => {
  const people: Person[] = [];
  for (const s of useSession.getState().singers)
    if (s.name.trim()) people.push(make(s.name, people));
  return people;
};

export const useRoster = create<Roster>()(
  persist(
    (set, get) => ({
      people: seed(),
      add: (name) => {
        const p = make(name, get().people);
        set((s) => ({ people: [...s.people, p] }));
        return p;
      },
      update: (id, patch) =>
        set((s) => ({ people: s.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
      remove: (id) => set((s) => ({ people: s.people.filter((p) => p.id !== id) })),
    }),
    { name: 'caraokay-turma' },
  ),
);
