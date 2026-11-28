// Vite defines this only for the website. Expo continues to select Firebase using its existing setup.
export const stagingFirebaseConfig =
  typeof __FIREBASE_STAGING_CONFIG__ === 'undefined' ? null : __FIREBASE_STAGING_CONFIG__
