import Dexie, { type EntityTable } from 'dexie'

export type Note = {
  id: string
  title: string
  body: string
  createdAt: number
  updatedAt: number
  /** normalized bge-small embedding (384 dims) */
  vec: number[]
  source?: string
}

export type Meta = { key: string; value: unknown }

/** spaced-repetition state for one note (Leitner boxes) */
export type Review = { noteId: string; box: number; due: number; lastAt: number; right: number; wrong: number }

export const db = new Dexie('nebula') as Dexie & {
  notes: EntityTable<Note, 'id'>
  meta: EntityTable<Meta, 'key'>
  reviews: EntityTable<Review, 'noteId'>
}

db.version(1).stores({
  notes: 'id, updatedAt',
  meta: 'key',
})
db.version(2).stores({
  notes: 'id, updatedAt',
  meta: 'key',
  reviews: 'noteId, due',
})

export const noteText = (n: Pick<Note, 'title' | 'body'>) => `${n.title}\n\n${n.body}`.slice(0, 2000)
