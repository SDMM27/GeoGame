import { createHash } from 'node:crypto'
import webConfig from './firebase-staging-web.json' with { type: 'json' }

const { apiKeySha256, ...firebaseConfig } = webConfig

export function isFirebaseStaging(env = process.env) {
  const setting = env.FIREBASE_STAGING
  if (setting === '1') return true
  if (!setting || setting === '0') return false
  throw new Error('FIREBASE_STAGING must be 0 or 1')
}

export function firebaseServiceAccount(env = process.env) {
  if (!isFirebaseStaging(env)) return JSON.parse(env.FIREBASE_SERVICE_ACCOUNT)
  let account
  try {
    account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT)
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT must be valid staging credentials JSON')
  }
  if (
    account?.project_id !== firebaseConfig.projectId
    || typeof account.client_email !== 'string'
    || !account.client_email.endsWith(`@${firebaseConfig.projectId}.iam.gserviceaccount.com`)
    || typeof account.private_key !== 'string'
    || !account.private_key
  ) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT must belong to the GeoGame staging project')
  }
  // Pass only the fields that were checked: firebase-admin prefers camelCase aliases if they are present.
  return {
    project_id: account.project_id,
    client_email: account.client_email,
    private_key: account.private_key,
    private_key_id: account.private_key_id,
  }
}

export function firebaseWebApiKey(env, defaultKey) {
  if (!isFirebaseStaging(env)) return env.FIREBASE_WEB_API_KEY || defaultKey
  const key = env.FIREBASE_WEB_API_KEY
  if (!key || createHash('sha256').update(key).digest('hex') !== apiKeySha256) {
    throw new Error('FIREBASE_WEB_API_KEY must be the GeoGame staging web key')
  }
  return key
}

export function stagingFirebaseWebConfig(env = process.env) {
  if (!isFirebaseStaging(env)) return null
  if ((env.VERCEL === '1' || env.VERCEL_ENV) && (env.VERCEL_ENV !== 'preview' || env.VERCEL_GIT_COMMIT_REF !== 'dev')) {
    throw new Error('Firebase staging is allowed only on the Vercel dev preview')
  }
  if (env.VITE_USE_EMULATORS === '1' || env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error('Firebase staging and local emulators cannot be enabled together')
  }
  firebaseServiceAccount(env)
  return { ...firebaseConfig, apiKey: firebaseWebApiKey(env) }
}
