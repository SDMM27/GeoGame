// Player titles (src/utils/titles.js): grants a title to accounts, or takes it back. Firestore rules forbid a client
// from writing users/{uid}.titles, so this runs with the Admin SDK. It never changes anything unless --apply is given,
// and then asks for a confirmation.
//
//   node scripts/grantTitle.mjs alpha Pseudo1 Pseudo2        dry run: for each username, the account it matches and
//                                                            whether it already has the title
//   node scripts/grantTitle.mjs alpha Pseudo1 Pseudo2 --apply
//                                                            grants the title to the accounts found (asks first)
//   node scripts/grantTitle.mjs alpha Pseudo1 --revoke --apply
//                                                            takes it back: also stops wearing it (users/{uid}.title)
//                                                            and resets the avatar frame it unlocks
//
// The usernames are matched the way the site does (usernames/{key}, see usernameKey in src/utils/usernameRules.mjs: case
// and extra spaces don't matter). Quote a username that has spaces. Add --yes to skip the question (scripts, tests on
// the emulator).
//
// Credentials, in this order:
//   - FIRESTORE_EMULATOR_HOST set (npm run emulators): the emulator, no key, project geogame-sdmm;
//   - --key path/to/serviceAccount.json, or the FIREBASE_SERVICE_ACCOUNT variable (the JSON itself), as for api/;
//   - else the application default credentials (gcloud auth application-default login).
// A service account key is generated in Firebase console > Project settings > Service accounts. Keep it out of the
// repository (serviceAccount*.json is git-ignored).
import { readFileSync } from 'fs'
import { pathToFileURL } from 'url'
import { createInterface } from 'readline/promises'
import { applicationDefault, cert, initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { TITLES_BY_ID } from '../src/utils/titles.js'
import { usernameKey } from '../src/utils/usernameRules.mjs'

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'geogame-sdmm'

// The avatar frames each title unlocks (the `title` items of FRAMES in src/utils/decorations.js, which can't be imported
// here: it pulls in the Firebase client). scripts/grantTitle.test.mjs checks both lists match.
export const FRAMES_OF_TITLE = { alpha: ['alpha'] }

// Splits the command line: { titleId, names, revoke, apply, yes, key }. Everything after the title id that is not an
// option is a username; `--key` takes the next argument.
export function parseArgs(argv) {
  const rest = []
  const parsed = { revoke: false, apply: false, yes: false, key: undefined }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--revoke') parsed.revoke = true
    else if (arg === '--apply') parsed.apply = true
    else if (arg === '--yes') parsed.yes = true
    else if (arg === '--key') parsed.key = argv[++i]
    else rest.push(arg)
  }
  return { ...parsed, titleId: rest[0], names: rest.slice(1) }
}

// What to change on a users/{uid} document (its data) to grant or take back `titleId`: { has, change, unwear, resetFrame }.
// `change` false: nothing to do (already granted, or never had it).
export function planChange(titleId, data, { revoke }) {
  const has = Array.isArray(data?.titles) && data.titles.includes(titleId)
  if (!revoke) return { has, change: !has, unwear: false, resetFrame: false }
  return {
    has,
    change: has,
    unwear: data?.title === titleId,
    resetFrame: (FRAMES_OF_TITLE[titleId] ?? []).includes(data?.decoration?.frame),
  }
}

// The Firestore update for a plan; `sentinels` is FieldValue (a parameter so the plan can be tested without Firebase).
export function updateFor(titleId, plan, { revoke }, sentinels = FieldValue) {
  if (!revoke) return { titles: sentinels.arrayUnion(titleId) }
  return {
    titles: sentinels.arrayRemove(titleId),
    ...(plan.unwear && { title: sentinels.delete() }),
    ...(plan.resetFrame && { 'decoration.frame': 'none' }),
  }
}

function describePlan(plan, titleId, { revoke }) {
  if (!revoke) return plan.has ? `already has "${titleId}"` : `will be granted "${titleId}"`
  if (!plan.has) return `does not have "${titleId}"`
  const extra = [plan.unwear && 'stops wearing it', plan.resetFrame && 'frame reset to none'].filter(Boolean)
  return `will lose "${titleId}"${extra.length ? ` (${extra.join(', ')})` : ''}`
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const { titleId, names, revoke, apply, yes } = args
  if (!titleId || !TITLES_BY_ID[titleId] || names.length === 0) {
    console.error(`Usage: node scripts/grantTitle.mjs <title> <username>... [--revoke] [--apply] [--yes] [--key serviceAccount.json]`)
    console.error(`Known titles: ${Object.keys(TITLES_BY_ID).join(', ')}${titleId && !TITLES_BY_ID[titleId] ? `. Unknown title "${titleId}".` : ''}`)
    process.exit(1)
  }

  const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST)
  const credentials = () => {
    if (args.key) return cert(JSON.parse(readFileSync(args.key, 'utf8')))
    if (process.env.FIREBASE_SERVICE_ACCOUNT) return cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))
    return applicationDefault()
  }
  initializeApp(emulator ? { projectId: PROJECT_ID } : { credential: credentials(), projectId: PROJECT_ID })
  const db = getFirestore()

  const found = []
  let missing = 0
  for (const asked of names) {
    const key = usernameKey(asked)
    const entry = key ? await db.collection('usernames').doc(key).get() : null
    if (!entry?.exists) {
      missing++
      console.log(`${asked}  NOT FOUND (no account with that username)`)
      continue
    }
    const { uid, username } = entry.data()
    const user = await db.collection('users').doc(uid).get()
    const plan = planChange(titleId, user.data(), { revoke })
    found.push({ ref: user.ref, plan })
    console.log(`${asked}  ->  ${username}  uid ${uid}  ${describePlan(plan, titleId, { revoke })}`)
  }

  const todo = found.filter(({ plan }) => plan.change)
  const verb = revoke ? 'revoke' : 'grant'
  console.log(`\n${found.length} account(s) found, ${missing} not found, ${todo.length} to ${verb}.`)
  if (todo.length === 0) return
  if (!apply) return console.log(`Dry run: nothing changed. Add --apply to ${verb} "${titleId}" on ${todo.length} account(s).`)
  if (!emulator) console.log(`!! Project ${PROJECT_ID}: this is the real database.`)
  if (!yes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    try {
      const answer = await rl.question(`${verb} "${titleId}" on ${todo.length} account(s)? Type "${verb}" to confirm: `)
      if (answer.trim().toLowerCase() !== verb) return console.log('Cancelled, nothing changed.')
    } finally {
      rl.close()
    }
  }
  for (const { ref, plan } of todo) await ref.update(updateFor(titleId, plan, { revoke }))
  console.log(`Done: "${titleId}" ${revoke ? 'revoked from' : 'granted to'} ${todo.length} account(s).`)
}

// Only when run from the command line, so the tests can import the helpers
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main()
