import { limitRefusalNotice, refusalNotice } from '../src/limits'

const DOCS = 'https://stonejs.dev/docs/adapters/node-http#request-limits'

describe('refusalNotice', () => {
  it('is one line: the status, the reason, the advice and the documentation address', () => {
    const line = refusalNotice({ status: 415, reason: 'it is a multipart request', advice: 'Parse it.' })

    expect(line).toBe(`Request refused with 415: it is a multipart request. Parse it. Documentation: ${DOCS}`)
    expect(line).not.toContain('\n')
  })
})

describe('limitRefusalNotice', () => {
  it('names a count limit with its key and value, and advises twice that count', () => {
    expect(limitRefusalNotice({ status: 413, what: 'it carries too many files', key: 'stone.http.files.upload.limits.files', limit: 20 })).toBe(
      'Request refused with 413: it carries too many files (limit stone.http.files.upload.limits.files: 20). ' +
      "Raise the limit with blueprint.set('stone.http.files.upload.limits.files', 40) in a configuration step. " +
      `Documentation: ${DOCS}`
    )
  })

  it('says that 0 turns the check off only when it does', () => {
    const off = limitRefusalNotice({ status: 431, what: 'it carries 101 headers', key: 'stone.http.limits.maxHeaders', limit: 100, canDisable: true })
    const kept = limitRefusalNotice({ status: 431, what: 'it carries 101 headers', key: 'stone.http.limits.maxHeaders', limit: 100 })

    expect(off).toContain("blueprint.set('stone.http.limits.maxHeaders', 200) in a configuration step, or set it to 0 to turn the check off.")
    expect(kept).toContain("blueprint.set('stone.http.limits.maxHeaders', 200) in a configuration step.")
    expect(kept).not.toContain('turn the check off')
  })

  it.each([
    [200, '200b', '400b'],
    [1024, '1kb', '2kb'],
    [1536, '1.5kb', '3kb'],
    [100 * 1024, '100kb', '200kb'],
    [10 * 1024 ** 2, '10mb', '20mb'],
    [1.5 * 1024 ** 3, '1.5gb', '3gb'],
    [1000, '1000b', '1.95kb'],
    [1403, '1.37kb', '2.74kb']
  ])('writes the size of %d bytes the way a configuration does: %s, and %s once doubled', (bytes, shown, raised) => {
    const line = limitRefusalNotice({ status: 413, what: 'a file is too large', key: 'stone.http.files.upload.limits.fileSize', limit: bytes, unit: 'bytes' })

    expect(line).toContain(`(limit stone.http.files.upload.limits.fileSize: ${shown})`)
    expect(line).toContain(`blueprint.set('stone.http.files.upload.limits.fileSize', '${raised}')`)
  })
})
