import { describe, expect, it } from 'vitest'
import { DB_KEY, DRAFT_PREFIX, USER_KEY, migrateStorageKeys } from './storageMigration'

/** Minimal in-memory Storage for tests */
function memoryStorage(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init))
  return {
    get length() {
      return m.size
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  }
}

const OLD = ['archana', 'garments'].join('-')
const OLD_DRAFT = ['archana', 'draft:'].join('-')

describe('storage key migration', () => {
  it('moves db, user and drafts to the new keys and deletes the old ones', () => {
    const s = memoryStorage({
      [`${OLD}:db:v1`]: '{"version":5,"inwards":[1]}',
      [`${OLD}:user`]: 'owner',
      [`${OLD_DRAFT}p10:packing`]: '{"prodQty":"980"}',
      [`${OLD_DRAFT}p10:packing:grid`]: '{"sizes":["M"]}',
    })
    expect(migrateStorageKeys(s)).toBe(4)
    expect(s.getItem(DB_KEY)).toBe('{"version":5,"inwards":[1]}')
    expect(s.getItem(USER_KEY)).toBe('owner')
    expect(s.getItem(`${DRAFT_PREFIX}p10:packing`)).toBe('{"prodQty":"980"}')
    expect(s.getItem(`${DRAFT_PREFIX}p10:packing:grid`)).toBe('{"sizes":["M"]}')
    expect(s.length).toBe(4)
    for (let i = 0; i < s.length; i++) expect(s.key(i)).not.toMatch(/archana/i)
  })

  it('never overwrites data already under the new keys', () => {
    const s = memoryStorage({ [`${OLD}:user`]: 'old', [USER_KEY]: 'new' })
    expect(migrateStorageKeys(s)).toBe(0)
    expect(s.getItem(USER_KEY)).toBe('new')
    expect(s.getItem(`${OLD}:user`)).toBeNull()
  })

  it('does nothing when there is no old data', () => {
    const s = memoryStorage({ [DB_KEY]: '{}' })
    expect(migrateStorageKeys(s)).toBe(0)
    expect(s.getItem(DB_KEY)).toBe('{}')
  })
})
