import { Config } from '@stone-js/config'
import { httpCoreBlueprint } from '../../src/options/HttpConfig'
import { resolveUploadLimits } from '../../src/utils'
import { MetaRequestLimitsMiddleware, RequestLimitsMiddleware } from '../../src/middleware/RequestLimitsMiddleware'

describe('httpCoreBlueprint', () => {
  it('registers the request limits, so that configuring stone.http.limits is enough to enforce them', () => {
    expect(httpCoreBlueprint.stone.kernel?.middleware).toContain(MetaRequestLimitsMiddleware)
    expect(MetaRequestLimitsMiddleware).toMatchObject({ module: RequestLimitsMiddleware, isClass: true })
  })

  it('ships limits that a browser never reaches', () => {
    expect(httpCoreBlueprint.stone.http?.limits).toEqual({ maxHeaders: 100, maxCookies: 50 })
  })

  it('writes down the upload limits that are in force, the ones the parser applies when nothing is configured', () => {
    // Two places say the same thing, the parser and the blueprint an application reads: this is what
    // keeps them from drifting apart.
    const written = httpCoreBlueprint.stone.http?.files?.upload?.limits

    expect(resolveUploadLimits(written)).toEqual(resolveUploadLimits({}))
  })

  it('keeps the other defaults when an application sets one limit by its key', () => {
    // How a `@Configuration` class writes a value: by the dotted key of the one thing it changes.
    const blueprint = Config.create()
    blueprint.set(httpCoreBlueprint)

    blueprint.set('stone.http.files.upload.limits.fileSize', '5mb')
    blueprint.set('stone.http.limits.maxCookies', 20)

    expect(resolveUploadLimits(blueprint.get('stone.http.files.upload.limits'))).toEqual({
      ...resolveUploadLimits({}),
      fileSize: 5 * 1024 * 1024
    })
    expect(blueprint.get('stone.http.limits')).toEqual({ maxHeaders: 100, maxCookies: 20 })
  })
})
