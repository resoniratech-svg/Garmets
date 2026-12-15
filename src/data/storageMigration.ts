// One-time move of browser storage from the old business name's keys to the new ones.
// Runs once at app start, before anything reads storage. Safe to run again: it only
// copies a key when the new key is not there yet, then removes the old key.

const OLD_DB = 'archana-garments:db:v1'
const OLD_USER = 'archana-garments:user'
const OLD_DRAFT = 'archana-draft:'

export const DB_KEY = 'garments:db:v1'
export const USER_KEY = 'garments:user'
export const DRAFT_PREFIX = 'garments-draft:'

/** Moves old keys to new keys. Returns how many keys were moved. */
export function migrateStorageKeys(store: Storage = localStorage): number {
  const pairs: [string, string][] = [
    [OLD_DB, DB_KEY],
    [OLD_USER, USER_KEY],
  ]
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i)
    if (k?.startsWith(OLD_DRAFT)) pairs.push([k, DRAFT_PREFIX + k.slice(OLD_DRAFT.length)])
  }
  let moved = 0
  for (const [oldKey, newKey] of pairs) {
    const value = store.getItem(oldKey)
    if (value == null) continue
    if (store.getItem(newKey) == null) {
      store.setItem(newKey, value)
      moved++
    }
    // Only delete the old key once the new key holds data.
    if (store.getItem(newKey) != null) store.removeItem(oldKey)
  }
  return moved
}
