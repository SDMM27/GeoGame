// @vitest-environment node
// firestore.rules for accounts, usernames, game history and visitor names, against the Firestore emulator (npm run test:emulator).
import { readFileSync } from 'fs'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import firebase from 'firebase/compat/app'
import 'firebase/compat/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':')
const now = () => firebase.firestore.FieldValue.serverTimestamp()
const NBSP = String.fromCharCode(160)
const CREDENTIAL_UID = 'username-credential:123e4567-e89b-42d3-a456-426614174000'

let env

const as = (uid) => env.authenticatedContext(uid).firestore()
const anonymous = () => env.unauthenticatedContext().firestore()

// What claimUsername (src/utils/account.js) does: both documents in one transaction.
const claim = (db, uid, username, { key = username.toLowerCase(), user = {}, name = {} } = {}) => {
  const batch = db.batch()
  batch.set(db.doc(`usernames/${key}`), { uid, username, ...name })
  batch.set(db.doc(`users/${uid}`), { username, usernameKey: key, createdAt: now(), ...user })
  return batch.commit()
}

const score = (overrides = {}) => {
  const data = { name: 'Alice', uid: 'alice', score: 10, difficulty: 'Facile', gameType: 'PLACEMENT', ...overrides }
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined))
}
const game = (overrides = {}) => {
  const data = { gameType: 'PLACEMENT', mode: 'standard', score: 12, found: 10, total: 20, elapsedTime: 4500, playedAt: now(), ...overrides }
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined))
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'geogame-sdmm',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host, port: Number(port) },
  })
})

afterAll(() => env.cleanup())

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await db.doc('usernames/alice').set({ uid: 'alice', username: 'Alice' })
    await db.doc('users/alice').set({ username: 'Alice' })
  })
})

describe('credential-only Firebase identities', () => {
  it('can read public profiles but cannot claim a player name', async () => {
    const db = as(CREDENTIAL_UID)
    await assertSucceeds(db.doc('users/alice').get())
    await assertSucceeds(db.doc('usernames/alice').get())
    await assertFails(claim(db, CREDENTIAL_UID, 'Credential'))
  })

  it('cannot act as a player even with an existing profile', async () => {
    const profile = `users/${CREDENTIAL_UID}`
    const device = `${profile}/pushTokens/ExponentPushToken[abc]`
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore()
      const batch = db.batch()
      batch.set(db.doc(profile), { username: 'Credential', usernameKey: 'credential' })
      batch.set(db.doc('usernames/credential'), { uid: CREDENTIAL_UID, username: 'Credential' })
      batch.set(db.doc(device), { token: 'ExponentPushToken[abc]' })
      await batch.commit()
    })

    const db = as(CREDENTIAL_UID)
    await assertFails(db.doc(profile).update({ communityAt: now() }))
    await assertFails(db.doc(`${profile}/games/round`).set(game()))
    await assertFails(db.doc(device).get())
    await assertFails(db.collection('scores').add(score({ name: 'Credential', uid: CREDENTIAL_UID })))
  })
})

describe('claiming a username', () => {
  it('keeps username credentials private and reserves the account type marker for the server', async () => {
    const credential = 'usernameCredentials/alice'
    await env.withSecurityRulesDisabled((context) => context.firestore().doc(credential).set({ recoveryHash: 'test' }))
    await assertFails(as('alice').doc(credential).get())
    await assertFails(anonymous().doc(credential).get())
    await assertFails(as('alice').doc(credential).update({ recoveryHash: 'other' }))
    await assertFails(claim(as('bob'), 'bob', 'Bob', { user: { usernamePassword: true } }))
  })

  it('leaves deletion of username-password profiles and their directory entries to the server', async () => {
    await env.withSecurityRulesDisabled((context) => context.firestore().doc('users/alice').update({ usernamePassword: true }))
    const db = as('alice')
    const removal = db.batch()
    removal.delete(db.doc('users/alice'))
    removal.delete(db.doc('usernames/alice'))
    await assertFails(removal.commit())
  })

  it('refuses an explicitly offensive username', async () => {
    await assertFails(claim(as('bob'), 'bob', 'Connard42'))
    await assertFails(claim(as('bob'), 'bob', 'ПИДОР'))
    await assertSucceeds(claim(as('bob'), 'bob', 'Scunthorpe'))
  })

  it('lets a new account claim a username (sign-up, or the first Google sign-in)', async () => {
    await assertSucceeds(claim(as('bob'), 'bob', 'Bob'))
  })

  it('accepts accents, spaces, digits and . _ - in a username', async () => {
    await assertSucceeds(claim(as('bob'), 'bob', 'Éloïse du 13_a.b-c'))
  })

  it('still accepts an older client that sends no usernameKey (ASCII usernames)', async () => {
    const db = as('bob')
    const batch = db.batch()
    batch.set(db.doc('usernames/bob'), { uid: 'bob', username: 'Bob' })
    batch.set(db.doc('users/bob'), { username: 'Bob', createdAt: now() })
    await assertSucceeds(batch.commit())
  })

  it("refuses a usernameKey pointing at someone else's username", async () => {
    await assertFails(claim(as('mallory'), 'mallory', 'Mallory', { user: { usernameKey: 'alice' } }))
    await assertFails(claim(as('mallory'), 'mallory', 'Alice', { key: 'mallory', user: { usernameKey: 'alice' } }))
  })

  it('works in a transaction like claimUsername', async () => {
    const db = as('bob')
    await assertSucceeds(
      db.runTransaction(async (transaction) => {
        const claimed = await transaction.get(db.doc('usernames/bob'))
        if (claimed.exists) throw new Error('taken')
        transaction.set(db.doc('usernames/bob'), { uid: 'bob', username: 'Bob' })
        transaction.set(db.doc('users/bob'), { username: 'Bob', createdAt: now() })
      }),
    )
  })

  it('refuses a user document alone, with a username the account does not own', async () => {
    await assertFails(as('mallory').doc('users/mallory').set({ username: 'Alice', createdAt: now() }))
    await assertFails(as('mallory').doc('users/mallory').set({ username: 'Mallory', createdAt: now() }))
  })

  it('refuses taking a username that is already taken', async () => {
    await assertFails(claim(as('mallory'), 'mallory', 'Alice'))
    await assertFails(claim(as('mallory'), 'mallory', 'ALICE'))
  })

  it('refuses a usernames document for another account', async () => {
    await assertFails(claim(as('mallory'), 'bob', 'Bob'))
    await assertFails(as('mallory').doc('usernames/bob').set({ uid: 'bob', username: 'Bob' }))
  })

  it('refuses a document id that is not the lowercase username', async () => {
    await assertFails(claim(as('bob'), 'bob', 'Bob', { key: 'Bob' }))
    await assertFails(claim(as('bob'), 'bob', 'Bob', { key: 'someoneelse' }))
  })

  it('refuses usernames that validateUsername refuses', async () => {
    const bad = ['ab', 'a'.repeat(61), ' Bob', 'Bob ', 'Bo  b', 'Bo\tb', `Bo${NBSP}b`, 'Bo\nb', 'Bo/b', '.Bob', '-Bob', 'Bob!', 'Bob@home']
    for (const username of bad) {
      await assertFails(claim(as('bob'), 'bob', username, { key: username.toLowerCase().replace(/\//g, '_') }))
    }
  })

  it('refuses extra fields on either document', async () => {
    await assertFails(claim(as('bob'), 'bob', 'Bob', { user: { admin: true } }))
    await assertFails(claim(as('bob'), 'bob', 'Bob', { name: { admin: true } }))
  })

  it('refuses a client-chosen creation date and a missing one', async () => {
    await assertFails(claim(as('bob'), 'bob', 'Bob', { user: { createdAt: new Date(2020, 1, 1) } }))
    const db = as('bob')
    const batch = db.batch()
    batch.set(db.doc('usernames/bob'), { uid: 'bob', username: 'Bob' })
    batch.set(db.doc('users/bob'), { username: 'Bob' })
    await assertFails(batch.commit())
  })

  it('refuses two usernames for one account', async () => {
    await assertFails(claim(as('alice'), 'alice', 'Alice2'))
    await assertFails(as('alice').doc('usernames/alice2').set({ uid: 'alice', username: 'Alice2' }))
    await assertSucceeds(claim(as('bob'), 'bob', 'Bob'))
    await assertFails(as('bob').doc('usernames/bobby').set({ uid: 'bob', username: 'Bobby' }))
  })

  it('refuses reserving a username without an account document pointing to it', async () => {
    await assertFails(as('bob').doc('usernames/bob').set({ uid: 'bob', username: 'Bob' }))
    await assertFails(as('bob').doc('usernames/squat').set({ uid: 'bob', username: 'Squat' }))
  })

  it('refuses signed-out requests', async () => {
    await assertFails(anonymous().doc('usernames/bob').set({ uid: 'bob', username: 'Bob' }))
    await assertFails(anonymous().doc('users/bob').set({ username: 'Bob', createdAt: now() }))
  })
})

describe('changing a username', () => {
  it('refuses rewriting the username of an account', async () => {
    await assertFails(as('alice').doc('users/alice').set({ username: 'Bob', createdAt: now() }))
    await assertFails(as('alice').doc('users/alice').update({ username: 'Bob' }))
    await assertFails(as('alice').doc('users/alice').update({ username: 'Alice', admin: true }))
  })

  it('refuses rewriting or stealing a usernames document', async () => {
    await assertFails(as('alice').doc('usernames/alice').update({ username: 'ALICE' }))
    await assertFails(as('mallory').doc('usernames/alice').set({ uid: 'mallory', username: 'Alice' }))
    await assertFails(as('mallory').doc('usernames/alice').delete())
  })

  it('refuses dropping one of the two documents alone', async () => {
    await assertFails(as('alice').doc('users/alice').delete())
    await assertFails(as('alice').doc('usernames/alice').delete())
  })

  it('refuses deleting the account document to claim another username while keeping the first', async () => {
    await assertFails(as('alice').doc('users/alice').delete())
    await assertFails(claim(as('alice'), 'alice', 'Alice2'))
  })
})

describe('public badges', () => {
  const badges = { top: ['streak_30', 'games_100'], count: 7 }

  it('lets an account publish its own badges, and anyone read them', async () => {
    await assertSucceeds(as('alice').doc('users/alice').update({ badges }))
    await assertSucceeds(as('alice').doc('users/alice').update({ badges: { top: [], count: 0 } }))
    await assertSucceeds(anonymous().doc('users/alice').get())
  })

  it("refuses someone else's badges, and a visitor's", async () => {
    await assertFails(as('mallory').doc('users/alice').update({ badges }))
    await assertFails(anonymous().doc('users/alice').update({ badges }))
  })

  it('refuses changing anything else along with the badges', async () => {
    await assertFails(as('alice').doc('users/alice').update({ badges, username: 'Bob' }))
    await assertFails(as('alice').doc('users/alice').update({ badges, admin: true }))
  })

  it('refuses malformed badges', async () => {
    const update = (value) => as('alice').doc('users/alice').update({ badges: value })
    await assertFails(update({ top: ['a', 'b', 'c', 'd'], count: 4 }))
    await assertFails(update({ top: [1], count: 1 }))
    await assertFails(update({ top: ['x'.repeat(41)], count: 1 }))
    await assertFails(update({ top: ['a'], count: -1 }))
    await assertFails(update({ top: ['a'], count: 201 }))
    await assertFails(update({ top: ['a'], count: 1.5 }))
    await assertFails(update({ top: ['a'], count: 1, extra: true }))
    await assertFails(update({ top: 'a', count: 1 }))
    await assertFails(update('streak_30'))
  })
})

describe('public challenges', () => {
  const challenges = ['capital_tour', 'hardcore_trio']

  it('lets an account store its own unlocked challenges, alone or with its badges', async () => {
    await assertSucceeds(as('alice').doc('users/alice').update({ challenges }))
    await assertSucceeds(as('alice').doc('users/alice').update({ challenges: [] }))
    await assertSucceeds(as('alice').doc('users/alice').update({ badges: { top: ['hardcore_trio'], count: 2 }, challenges }))
    await assertSucceeds(as('alice').doc('users/alice').update({ challenges: ['x'.repeat(40)] }))
    await assertSucceeds(as('alice').doc('users/alice').update({ challenges: Array.from({ length: 20 }, (_, i) => `c${i}`) }))
  })

  it("refuses someone else's challenges, and a visitor's", async () => {
    await assertFails(as('mallory').doc('users/alice').update({ challenges }))
    await assertFails(anonymous().doc('users/alice').update({ challenges }))
  })

  it('refuses malformed challenges', async () => {
    const update = (value) => as('alice').doc('users/alice').update({ challenges: value })
    await assertFails(update('capital_tour'))
    await assertFails(update([1]))
    await assertFails(update(['ok', { id: 'x' }]))
    await assertFails(update(['x'.repeat(41)]))
    await assertFails(update(Array.from({ length: 21 }, (_, i) => `c${i}`)))
    await assertFails(update({ capital_tour: true }))
  })

  it('refuses changing anything else along with the challenges', async () => {
    await assertFails(as('alice').doc('users/alice').update({ challenges, username: 'Bob' }))
    await assertFails(as('alice').doc('users/alice').update({ challenges, admin: true }))
  })
})

describe('profile decoration', () => {
  const decoration = { frame: 'gold', color: 'sky' }

  it('lets an account pick its own decoration, alone or with its badges, and anyone read it', async () => {
    await assertSucceeds(as('alice').doc('users/alice').update({ decoration }))
    await assertSucceeds(as('alice').doc('users/alice').update({ decoration: { frame: 'none', color: 'default' } }))
    await assertSucceeds(as('alice').doc('users/alice').update({ decoration, badges: { top: [], count: 0 } }))
    await assertSucceeds(as('alice').doc('users/alice').update({ decoration: { frame: 'x'.repeat(40), color: 'y' } }))
    await assertSucceeds(anonymous().doc('users/alice').get())
  })

  it("refuses someone else's decoration, and a visitor's", async () => {
    await assertFails(as('mallory').doc('users/alice').update({ decoration }))
    await assertFails(anonymous().doc('users/alice').update({ decoration }))
  })

  it('refuses a malformed decoration', async () => {
    const update = (value) => as('alice').doc('users/alice').update({ decoration: value })
    await assertFails(update('gold'))
    await assertFails(update({ frame: 'gold' }))
    await assertFails(update({ frame: 'gold', color: 'sky', emblem: 'star' }))
    await assertFails(update({ frame: 1, color: 'sky' }))
    await assertFails(update({ frame: '', color: 'sky' }))
    await assertFails(update({ frame: 'x'.repeat(41), color: 'sky' }))
  })

  it('refuses changing anything else along with the decoration', async () => {
    await assertFails(as('alice').doc('users/alice').update({ decoration, username: 'Bob' }))
    await assertFails(as('alice').doc('users/alice').update({ decoration, admin: true }))
  })
  it('refuses an item unlocked at a higher level than the account has', async () => {
    const update = (value) => as('alice').doc('users/alice').update({ decoration: value })
    await assertFails(update({ frame: 'sunrise', color: 'default' }))
    await assertFails(update({ frame: 'none', color: 'lime' }))
    await env.withSecurityRulesDisabled((context) => context.firestore().doc('users/alice').update({ xp: { total: 450, level: 4 } }))
    await assertSucceeds(update({ frame: 'sunrise', color: 'peach' }))
    await assertFails(update({ frame: 'glacier', color: 'peach' }))
    await assertFails(update({ frame: 'none', color: 'turquoise' }))
  })

  it('refuses the pantheon frame without all four legend titles earned', async () => {
    const all = ['perfectionist', 'world_champion', 'untouchable', 'living_memory']
    const update = (value) => as('alice').doc('users/alice').update({ decoration: value })
    const earn = (earnedTitles) => env.withSecurityRulesDisabled((context) => context.firestore().doc('users/alice').update({ earnedTitles }))
    await assertFails(update({ frame: 'pantheon', color: 'default' }))
    await earn(all.slice(0, 3))
    await assertFails(update({ frame: 'pantheon', color: 'default' }))
    await earn([...all, 'explorer'])
    await assertSucceeds(update({ frame: 'pantheon', color: 'default' }))
  })
})

describe('profile title', () => {
  const grant = (titles) => env.withSecurityRulesDisabled((context) => context.firestore().doc('users/alice').update({ titles }))
  const ref = () => as('alice').doc('users/alice')

  it('lets an account wear a title it was granted, take it off and wear it again', async () => {
    await grant(['alpha'])
    await assertSucceeds(ref().update({ title: 'alpha' }))
    await assertSucceeds(ref().update({ title: firebase.firestore.FieldValue.delete() }))
    await assertSucceeds(ref().update({ title: 'alpha', decoration: { frame: 'gold', color: 'sky' } }))
  })

  it('refuses a title that was not granted, or a malformed one', async () => {
    await assertFails(ref().update({ title: 'alpha' }))
    await grant(['other'])
    await assertFails(ref().update({ title: 'alpha' }))
    await grant(['alpha'])
    await assertFails(ref().update({ title: 'unknown' }))
    await assertFails(ref().update({ title: ['alpha'] }))
    await assertFails(ref().update({ title: null }))
  })

  it('never lets a client write the granted titles', async () => {
    await assertFails(ref().update({ titles: ['alpha'] }))
    await assertFails(ref().update({ titles: ['alpha'], title: 'alpha' }))
    await grant(['alpha'])
    await assertFails(ref().update({ titles: ['alpha', 'other'] }))
    await assertFails(ref().update({ titles: firebase.firestore.FieldValue.delete() }))
  })

  it('lets an account wear a level title from that level, and a league title from that many weeks won', async () => {
    const server = (data) => env.withSecurityRulesDisabled((context) => context.firestore().doc('users/alice').update(data))
    await assertFails(ref().update({ title: 'traveler' }))
    await server({ xp: { total: 2000, level: 10 } })
    await assertSucceeds(ref().update({ title: 'traveler' }))
    await assertFails(ref().update({ title: 'adventurer' }))
    await assertFails(ref().update({ title: 'champion' }))
    await server({ league: { wins: 1, lastWin: '2026-W40' } })
    await assertSucceeds(ref().update({ title: 'champion' }))
    await assertFails(ref().update({ title: 'dynasty' }))
  })

  it('lets an account store the achievement titles it earned and wear one of them', async () => {
    await assertFails(ref().update({ title: 'master' }))
    await assertSucceeds(ref().update({ earnedTitles: ['master', 'night_owl'] }))
    await assertSucceeds(ref().update({ title: 'master' }))
    await assertFails(ref().update({ title: 'survivor' }))
    await assertSucceeds(ref().update({ earnedTitles: ['master'], badges: { top: ['master'], count: 1 } }))
  })

  it('refuses earned titles that are not achievement titles, or malformed', async () => {
    await assertFails(ref().update({ earnedTitles: ['alpha'] }))
    await assertFails(ref().update({ earnedTitles: ['traveler'] }))
    await assertFails(ref().update({ earnedTitles: ['unknown'] }))
    await assertFails(ref().update({ earnedTitles: 'master' }))
    await assertFails(ref().update({ earnedTitles: Array.from({ length: 41 }, () => 'master') }))
    await assertFails(as('mallory').doc('users/alice').update({ earnedTitles: ['master'] }))
  })

  it("refuses someone else's title, and a visitor's", async () => {
    await grant(['alpha'])
    await assertFails(as('mallory').doc('users/alice').update({ title: 'alpha' }))
    await assertFails(anonymous().doc('users/alice').update({ title: 'alpha' }))
  })

  it('only gives the alpha frame to an account holding the alpha title', async () => {
    const update = (value) => ref().update({ decoration: value })
    await assertFails(update({ frame: 'alpha', color: 'default' }))
    await grant(['other'])
    await assertFails(update({ frame: 'alpha', color: 'default' }))
    await grant(['alpha'])
    await assertSucceeds(update({ frame: 'alpha', color: 'default' }))
    await assertSucceeds(update({ frame: 'gold', color: 'sky' }))
  })

  it('keeps accepting what an older client writes: a known frame and a color, no title', async () => {
    await assertSucceeds(ref().update({ decoration: { frame: 'gold', color: 'mint' } }))
    await grant(['alpha'])
    await assertSucceeds(ref().update({ title: 'alpha' }))
    await assertSucceeds(ref().update({ decoration: { frame: 'gold', color: 'mint' } }))
  })
})

describe('avatar flag', () => {
  const unlock = (flags) =>
    env.withSecurityRulesDisabled((context) => context.firestore().doc('users/alice').update({ flags: { unlocked: flags, current: null, pieces: 0 } }))

  it('lets an account wear a flag of its own collection, change it and take it off', async () => {
    await unlock(['FR', 'JP'])
    await assertSucceeds(as('alice').doc('users/alice').update({ avatarFlag: 'FR' }))
    await assertSucceeds(as('alice').doc('users/alice').update({ avatarFlag: 'JP', decoration: { frame: 'gold', color: 'sky' } }))
    await assertSucceeds(as('alice').doc('users/alice').update({ avatarFlag: firebase.firestore.FieldValue.delete() }))
  })

  it('refuses a flag not unlocked, a malformed one, and on someone else', async () => {
    await assertFails(as('alice').doc('users/alice').update({ avatarFlag: 'FR' }))
    await unlock(['FR'])
    await assertFails(as('alice').doc('users/alice').update({ avatarFlag: 'BR' }))
    await assertFails(as('alice').doc('users/alice').update({ avatarFlag: ['FR'] }))
    await assertFails(as('alice').doc('users/alice').update({ avatarFlag: null }))
    await assertFails(as('mallory').doc('users/alice').update({ avatarFlag: 'FR' }))
  })

  it('refuses unlocking a flag along with wearing it', async () => {
    await assertFails(as('alice').doc('users/alice').update({ avatarFlag: 'BR', flags: { unlocked: ['BR'], current: null, pieces: 0 } }))
  })

  it('only permits equipping historical flags already unlocked by the server', async () => {
    const ref = as('alice').doc('users/alice')
    await assertFails(ref.update({ avatarFlag: 'ussr' }))
    await assertFails(ref.update({ avatarFlag: 'ussr', historicalFlags: { unlocked: ['ussr'] } }))
    await env.withSecurityRulesDisabled((context) => context.firestore().doc('users/alice').update({ historicalFlags: { unlocked: ['ussr'] } }))
    await assertSucceeds(ref.update({ avatarFlag: 'ussr' }))
    await assertFails(ref.update({ avatarFlag: 'qing' }))
    await assertFails(as('mallory').doc('users/alice').update({ avatarFlag: 'ussr' }))
    await unlock(['FR'])
    await assertSucceeds(ref.update({ avatarFlag: 'FR' }))
  })
})

describe('XP', () => {
  it('refuses the player writing their own XP, alone or along with something they may write', async () => {
    const xp = { total: 999999, level: 99 }
    await assertFails(as('alice').doc('users/alice').update({ xp }))
    await assertFails(as('alice').doc('users/alice').update({ xp, decoration: { frame: 'crown', color: 'gilded' } }))
    await assertFails(as('alice').doc('users/alice').update({ 'xp.level': 99 }))
    await assertFails(claim(as('bob'), 'bob', 'Bob', { user: { xp } }))
  })
})

describe('league wins', () => {
  it('refuses the player writing their own league title, alone or along with something they may write', async () => {
    const league = { wins: 99, lastWin: '2026-W41' }
    await assertFails(as('alice').doc('users/alice').update({ league }))
    await assertFails(as('alice').doc('users/alice').update({ league, badges: { top: [], count: 0 } }))
    await assertFails(as('alice').doc('users/alice').update({ 'league.wins': 99 }))
    await assertFails(claim(as('bob'), 'bob', 'Bob', { user: { league } }))
  })
})

describe('flag collection and mastery', () => {
  const flags = { unlocked: ['FR', 'JP'], current: 'BR', pieces: 2 }

  it('refuses the player writing their own flags, alone or along with something they may write', async () => {
    await assertFails(as('alice').doc('users/alice').update({ flags }))
    await assertFails(as('alice').doc('users/alice').update({ flags, badges: { top: [], count: 0 } }))
    await assertFails(as('alice').doc('users/alice').update({ 'flags.pieces': 3 }))
    await assertFails(claim(as('bob'), 'bob', 'Bob', { user: { flags } }))
  })

  it('refuses the player writing their own scrolls, alone or along with something they may write', async () => {
    const scrolls = { unlocked: ['continents-1858', 'turin-papyrus'], seals: 1 }
    await assertFails(as('alice').doc('users/alice').update({ scrolls }))
    await assertFails(as('alice').doc('users/alice').update({ scrolls, badges: { top: [], count: 0 } }))
    await assertFails(as('alice').doc('users/alice').update({ 'scrolls.seals': 4 }))
    await assertFails(claim(as('bob'), 'bob', 'Bob', { user: { scrolls } }))
  })

  it('refuses any client writing the mastery, and lets anyone read it', async () => {
    const mastery = { placement: ['France'], flags: [], hardcore: [], updatedAt: 1 }
    await assertFails(as('alice').doc('mastery/alice').set(mastery))
    await assertFails(anonymous().doc('mastery/alice').set(mastery))
    await env.withSecurityRulesDisabled((context) => context.firestore().doc('mastery/alice').set(mastery))
    await assertFails(as('alice').doc('mastery/alice').update({ flags: ['France'] }))
    await assertFails(as('alice').doc('mastery/alice').delete())
    await assertSucceeds(anonymous().doc('mastery/alice').get())
    await assertSucceeds(as('bob').doc('mastery/alice').get())
  })
})

describe('community directory', () => {
  it('lets an account join with the server time, leave, and anyone list the members', async () => {
    await assertSucceeds(as('alice').doc('users/alice').update({ communityAt: now() }))
    await assertSucceeds(anonymous().collection('users').orderBy('communityAt', 'desc').limit(20).get())
    await assertSucceeds(as('alice').doc('users/alice').update({ communityAt: firebase.firestore.FieldValue.delete() }))
  })

  it('lets anyone search usernames by prefix', async () => {
    await assertSucceeds(
      as('bob').collection('usernames').orderBy(firebase.firestore.FieldPath.documentId()).startAt('al').endAt('al').limit(8).get()
    )
  })

  it("refuses someone else's membership, and a visitor's", async () => {
    await assertFails(as('mallory').doc('users/alice').update({ communityAt: now() }))
    await assertFails(anonymous().doc('users/alice').update({ communityAt: now() }))
  })

  it('refuses a made-up date, other values and extra fields', async () => {
    const update = (data) => as('alice').doc('users/alice').update(data)
    await assertFails(update({ communityAt: firebase.firestore.Timestamp.fromMillis(Date.now() + 86400000) }))
    await assertFails(update({ communityAt: true }))
    await assertFails(update({ communityAt: now(), username: 'Bob' }))
    await assertFails(update({ communityAt: now(), admin: true }))
  })
})

describe('top of the week', () => {
  it('can be read by anyone but written by no client', async () => {
    await env.withSecurityRulesDisabled((context) => context.firestore().doc('weeklyTop/current').set({ entries: [] }))
    await assertSucceeds(anonymous().doc('weeklyTop/current').get())
    await assertFails(as('alice').doc('weeklyTop/current').set({ entries: [{ uid: 'alice', points: 999 }] }))
    await assertFails(as('alice').doc('weeklyTop/current').delete())
    await assertFails(anonymous().doc('weeklyTop/current').set({ entries: [] }))
  })
})

describe('deleting an account', () => {
  const deleteBoth = (uid) => {
    const db = as(uid)
    const batch = db.batch()
    batch.delete(db.doc('usernames/alice'))
    batch.delete(db.doc('users/alice'))
    return batch.commit()
  }

  it('deletes usernames + users together, like deleteAccount', async () => {
    await assertSucceeds(deleteBoth('alice'))
  })

  it('frees the username for someone else afterwards', async () => {
    await deleteBoth('alice')
    await assertSucceeds(claim(as('bob'), 'bob', 'Alice'))
  })

  it("refuses deleting another account's documents", async () => {
    await assertFails(deleteBoth('mallory'))
  })

  it('lets an account without a profile delete itself (nothing to claim, nothing to delete)', async () => {
    await assertSucceeds(as('bob').doc('users/bob').delete())
  })
})

describe('push tokens keep their own rules', () => {
  const token = () => ({ token: 'ExponentPushToken[abc]', lang: 'fr', platform: 'ios', updatedAt: now() })

  it('lets the owner register and forget a device', async () => {
    await assertSucceeds(as('alice').doc('users/alice/pushTokens/ExponentPushToken[abc]').set(token()))
    await assertSucceeds(as('alice').doc('users/alice/pushTokens/ExponentPushToken[abc]').delete())
  })

  it('accepts a Web Push subscription from the web app, and nothing else under it', async () => {
    const web = (subscription, platform = 'web') => ({ token: 'abc123', lang: 'fr', platform, subscription, updatedAt: now() })
    const subscription = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'key', auth: 'secret' } }
    const doc = (uid = 'alice') => as(uid).doc('users/alice/pushTokens/abc123')
    await assertSucceeds(doc().set(web(subscription)))
    await assertFails(doc('mallory').set(web(subscription)))
    await assertFails(doc().set(web(subscription, 'ios')))
    const { subscription: _, ...withoutSubscription } = web(subscription)
    await assertFails(doc().set(withoutSubscription))
    await assertFails(doc().set(web({ ...subscription, endpoint: 'http://web.push.apple.com/abc' })))
    await assertFails(doc().set(web({ ...subscription, extra: 1 })))
    await assertFails(doc().set(web({ ...subscription, keys: { ...subscription.keys, extra: 'x' } })))
  })

  it('lets the owner turn the daily reminder off on a device, as a boolean only', async () => {
    const ref = as('alice').doc('users/alice/pushTokens/ExponentPushToken[abc]')
    await assertSucceeds(ref.set(token()))
    await assertSucceeds(ref.update({ dailyReminder: false }))
    await assertFails(ref.update({ dailyReminder: 'no' }))
    await assertFails(as('mallory').doc('users/alice/pushTokens/ExponentPushToken[abc]').update({ dailyReminder: true }))
  })

  it("refuses writing another account's tokens, or unknown fields", async () => {
    await assertFails(as('mallory').doc('users/alice/pushTokens/ExponentPushToken[abc]').set(token()))
    await assertFails(as('alice').doc('users/alice/pushTokens/ExponentPushToken[abc]').set({ ...token(), extra: 1 }))
  })
})

describe('game history', () => {
  const games = (uid = 'alice') => as(uid).collection(`users/${uid}/games`)

  it('records the games the website and the app build', async () => {
    const records = [
      game(),
      game({ mode: 'ascension', presetName: 'Europe', difficulty: 'Moyen', continent: 'Europe' }),
      game({ mode: 'multi', roomCode: 'ABC234', score: undefined }),
      { gameType: 'BORDER_GUESS', mode: 'daily', dailyKey: '2026-10-08', solved: true, attempts: 3, elapsedTime: 12000, playedAt: now() },
      { gameType: 'QUIZ', mode: 'daily', dailyKey: '2026-10-08', solved: false, attempts: 5, hints: 2, elapsedTime: 12000, playedAt: now() },
      { gameType: 'RANKING', mode: 'daily', dailyKey: '2026-10-08', score: 840, solved: true, attempts: 2, totalError: 31, playedAt: now() },
      { gameType: 'VOYAGE_VOYAGE', mode: 'daily', dailyKey: '2026-10-08', score: 70, solved: true, attempts: 6, optimal: 5, errors: 1, hints: 0, playedAt: now() },
      { gameType: 'QUIZ', mode: 'infinite', score: 40, correct: 8, answered: 10, bestStreak: 5, difficulty: 'Difficile', playedAt: now() },
      { gameType: 'COUNTRY_CLUE', mode: 'multi', roomCode: 'ABC234', found: 2, total: 3, elapsedTime: 33.5, playedAt: now() },
      { gameType: 'SURVIVAL', mode: 'survival', score: 14, total: 300, errors: 3, lives: 3, difficulty: 'FLAGS+QUIZ', elapsedTime: 98000, playedAt: now() },
    ]
    for (const record of records) await assertSucceeds(games().add(record))
  })

  it('records a daily game under its fixed id', async () => {
    const daily = { gameType: 'QUIZ', mode: 'daily', dailyKey: '2026-10-08', solved: true, attempts: 2, playedAt: now() }
    await assertSucceeds(as('alice').doc('users/alice/games/daily_QUIZ_2026-10-08').set(daily))
  })

  it('refuses unknown fields, wrong types, absurd values, a bad mode and a client-chosen date', async () => {
    await assertFails(games().add(game({ admin: true })))
    await assertFails(games().add(game({ mode: 'cheating' })))
    await assertFails(games().add(game({ gameType: 12 })))
    await assertFails(games().add(game({ score: 'many' })))
    await assertFails(games().add(game({ elapsedTime: -1 })))
    await assertFails(games().add(game({ found: 1e12 })))
    await assertFails(games().add(game({ solved: 'yes' })))
    await assertFails(games().add(game({ difficulty: 'x'.repeat(100) })))
    await assertFails(games().add(game({ playedAt: new Date(2020, 1, 1) })))
    await assertFails(games().add(game({ playedAt: undefined })))
  })

  it('refuses writing into another history, signed out, and editing a record', async () => {
    await assertFails(as('mallory').collection('users/alice/games').add(game()))
    await assertFails(anonymous().collection('users/alice/games').add(game()))
    const ref = await games().add(game())
    await assertFails(ref.update({ score: 999 }))
  })

  it('lets the owner delete the history, and anyone read it', async () => {
    const ref = await games().add(game())
    await assertSucceeds(anonymous().doc(ref.path).get())
    await assertFails(as('mallory').doc(ref.path).delete())
    await assertSucceeds(as('alice').doc(ref.path).delete())
  })
})

describe('leaderboard identity', () => {
  it('lets a signed-in account save a score under its username', async () => {
    await assertSucceeds(as('alice').collection('scores').add(score()))
  })

  it("refuses a score with another account's username, or without owning the uid", async () => {
    await assertFails(as('mallory').collection('scores').add(score()))
    await assertFails(as('mallory').collection('scores').add(score({ uid: 'mallory' })))
  })

  it('stops an account from faking its username in users/{uid} to publish scores', async () => {
    await assertFails(as('mallory').doc('users/mallory').set({ username: 'Alice', createdAt: now() }))
    await assertFails(as('mallory').collection('scores').add(score({ uid: 'mallory' })))
  })

  it('lets a visitor save under a free, normalized name', async () => {
    await assertSucceeds(anonymous().collection('scores').add(score({ name: 'Zoe', uid: undefined })))
    await assertSucceeds(anonymous().collection('scores').add(score({ name: 'Zoe Martin-Dupont', uid: undefined })))
  })

  it("refuses a visitor under an account's username, in any case or spacing", async () => {
    for (const name of ['Alice', 'alice', 'ALICE', 'Alice ', ' Alice', `Alice${NBSP}`, 'Alice\t']) {
      await assertFails(anonymous().collection('scores').add(score({ name, uid: undefined })))
    }
  })

  it('refuses a visitor name with double or edge whitespace', async () => {
    for (const name of ['Zoe ', ' Zoe', 'Zoe  Martin', `Zoe${NBSP}Martin`, 'Zoe\nMartin']) {
      await assertFails(anonymous().collection('scores').add(score({ name, uid: undefined })))
    }
  })

  it('applies the same visitor check to daily scores', async () => {
    const daily = (name) => ({ name, gameType: 'QUIZ', dailyKey: '2026-10-08', attempts: 3 })
    await assertSucceeds(anonymous().collection('daily_scores').add(daily('Zoe')))
    await assertFails(anonymous().collection('daily_scores').add(daily('Alice ')))
    await assertFails(anonymous().collection('daily_scores').add(daily('Zoe  Martin')))
  })
})
