import { describe, expect, it, vi } from 'vitest'
import { usernameAccountApiOrigin } from './usernameAccount'

vi.mock('../firebaseDeployment', () => ({
  stagingFirebaseConfig: { projectId: 'geogame-sdmm-staging' },
}))

describe('staging username account API', () => {
  it('keeps requests on the staging preview origin', () => {
    expect(usernameAccountApiOrigin('geo-game-git-dev-sdmms-projects.vercel.app')).toBe('')
  })
})
