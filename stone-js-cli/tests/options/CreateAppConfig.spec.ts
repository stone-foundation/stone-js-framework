import { createApp } from '../../src/options/CreateAppConfig'

describe('createApp defaults', () => {
  it('declares no option that points the scaffolder at a git repository', () => {
    // `startersRepo` suggested a custom starters source and did nothing: the scaffolder resolves
    // its starters from the `@stone-js/starters` link, or from the links given with `--starters`.
    expect(createApp).not.toHaveProperty('startersRepo')
  })

  it('keeps every default the scaffolder does read', () => {
    expect(createApp).toEqual({
      modules: [],
      initGit: true,
      testing: 'vitest',
      overwrite: false,
      typing: 'typescript',
      template: 'basic-service-declarative',
      linting: 'standard',
      packageManager: 'npm',
      projectName: 'stone-app'
    })
  })
})
