// Public address of the website (challenge links, "back to the site" link on the web app).
export const SITE_ORIGIN = 'https://geo-game.app'
// Website API (api/), overridable to test against a local server.
export const API_ORIGIN = process.env.EXPO_PUBLIC_API_ORIGIN || SITE_ORIGIN

// Legal pages of the website (src/pages/legal), opened from the profile tab.
export const legalUrl = (path: string) => `${SITE_ORIGIN}${path}`

// Google Play listing of the app (package com.sdmm27.geogame, see app.json). The APKs once published on GitHub
// (preview channel) can't update to it: UpdateBanner asks their players to switch.
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.sdmm27.geogame'
