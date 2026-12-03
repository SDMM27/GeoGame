// Player titles: a chip shown next to the username (leaderboards, profile), granted by the admin
// (scripts/grantTitle.mjs) and worn or not by the player. Shared by the website, the app and the admin script, so it
// imports nothing (no Firebase client).
// users/{uid}.titles: the ids granted, server only (firestore.rules never lets a client write it).
// users/{uid}.title: the id worn, written by the owner among the granted ones (firestore.rules: validTitle).
//
// `label` is a proper noun, the same in every language. The chip is a gradient pill (`from` to `to`) with a white
// disc holding `symbol` in `discColor`.
export const TITLES = [
  { id: 'alpha', label: 'Alpha', from: '#6d4bff', to: '#2f8cff', discColor: '#4b36d9', symbol: 'α' },
]

export const TITLES_BY_ID = Object.fromEntries(TITLES.map((title) => [title.id, title]))

// The granted title ids of a users/{uid} document that the catalog knows (an unknown one comes from a newer version).
export function readTitles(data) {
  const raw = data?.titles
  return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && TITLES_BY_ID[id]) : []
}
