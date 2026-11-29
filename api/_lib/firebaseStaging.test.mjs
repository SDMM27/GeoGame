import { describe, expect, it, vi } from 'vitest'
import { firebaseServiceAccount, firebaseWebApiKey, stagingFirebaseWebConfig } from './firebaseStaging.mjs'

vi.mock('./firebase-staging-web.json', async () => {
  const { createHash } = await import('node:crypto')
  return {
    default: {
      apiKeySha256: createHash('sha256').update('test-key').digest('hex'),
      projectId: 'geogame-sdmm-staging',
      authDomain: 'geogame-sdmm-staging.firebaseapp.com',
    },
  }
})

const account = {
  project_id: 'geogame-sdmm-staging',
  client_email: 'test@geogame-sdmm-staging.iam.gserviceaccount.com',
  private_key: 'unused test fixture',
  private_key_id: 'test-key-id',
}

const staging = {
  FIREBASE_STAGING: '1',
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify(account),
  FIREBASE_WEB_API_KEY: 'test-key',
  VERCEL_ENV: 'preview',
  VERCEL_GIT_COMMIT_REF: 'dev',
}

describe('GeoGame Firebase staging', () => {
  it('retains the current SDK and API defaults without the flag', () => {
    const env = { ...staging, FIREBASE_STAGING: undefined, FIREBASE_WEB_API_KEY: undefined }
    expect(stagingFirebaseWebConfig(env)).toBeNull()
    expect(firebaseWebApiKey(env, 'default')).toBe('default')
    expect(firebaseServiceAccount(env)).toEqual(account)
  })

  it('pairs the preview with the test project and its own API credentials', () => {
    expect(stagingFirebaseWebConfig(staging)).toEqual({
      projectId: account.project_id,
      authDomain: 'geogame-sdmm-staging.firebaseapp.com',
      apiKey: 'test-key',
    })
    expect(firebaseServiceAccount(staging)).toEqual(account)
    expect(firebaseWebApiKey(staging, 'default')).toBe('test-key')
  })

  it.each([
    { VERCEL_ENV: 'production' },
    { VERCEL: '1', VERCEL_ENV: undefined },
    { VERCEL_GIT_COMMIT_REF: 'other-preview' },
    { VITE_USE_EMULATORS: '1' },
    { FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' },
    { FIREBASE_STAGING: 'prod' },
    { FIREBASE_WEB_API_KEY: undefined },
    { FIREBASE_WEB_API_KEY: 'other-project-key' },
    { FIREBASE_SERVICE_ACCOUNT: undefined },
    { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ ...account, project_id: 'geogame-sdmm' }) },
    { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ ...account, client_email: 'test@geogame-sdmm.iam.gserviceaccount.com' }) },
  ])('rejects a mismatched configuration %j', (override) => {
    expect(() => stagingFirebaseWebConfig({ ...staging, ...override })).toThrow()
  })

  it('passes only verified service-account fields to the SDK in staging', () => {
    const extraAliases = { projectId: 'other-project', clientEmail: 'other', privateKey: 'other' }
    const env = { ...staging, FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ ...account, ...extraAliases }) }
    expect(firebaseServiceAccount(env)).toEqual(account)
  })

  it('also rejects mismatched Auth credentials at runtime', () => {
    expect(() => firebaseServiceAccount({
      ...staging,
      FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ ...account, project_id: 'geogame-sdmm' }),
    })).toThrow(/staging project/)
    expect(() => firebaseWebApiKey({ ...staging, FIREBASE_WEB_API_KEY: undefined }, 'default'))
      .toThrow(/staging web key/)
  })
})
