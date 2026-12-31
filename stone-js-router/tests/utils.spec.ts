import { RouteOptions } from '../src/Route'
import { RouteSegmentConstraint } from '../src/declarations'
import { uriRegex, pathRegex, domainRegex, buildDomainPattern, buildSegmentPattern, uriConstraints, getDomainConstraints, getSegmentsConstraints, isMetaComponentModule } from '../src/utils'

describe('Utils Tests', () => {
  let mockOptions: RouteOptions

  beforeEach(() => {
    mockOptions = {
      strict: false,
      method: 'GET',
      path: '/user/:id/',
      domain: '{sub}.example.com',
      rules: {
        id: /\d+/
      },
      defaults: {
        id: '1'
      }
    } as any
  })

  describe('isMetaComponentModule', () => {
    it('should check if the provided value is meta component or not', () => {
      expect(isMetaComponentModule({})).toBe(false)
      expect(isMetaComponentModule({ isComponent: true })).toBe(true)
    })
  })

  describe('uriRegex', () => {
    it('should generate a valid URI regex with strict mode disabled', () => {
      const regex = uriRegex(mockOptions)
      expect(regex).toBeInstanceOf(RegExp)
      expect(regex.test('sub.example.com/user/123')).toBe(true)
      expect(regex.test('sub.example.com/user/123/')).toBe(true)
    })

    it('should match the host, with or without a port, then the path', () => {
      const regex = uriRegex(mockOptions)
      expect(regex.exec('sub.example.com/user/123')?.groups).toEqual({ p0: 'sub', p1: '123' })
      expect(regex.exec('sub.example.com:3000/user/123')?.groups).toEqual({ p0: 'sub', p1: '123' })
      expect(regex.test('sub-example.com/user/123')).toBe(false)
      // A full URL is not a host and a path: the caller builds the host form, this never sees a scheme.
      expect(regex.test('https://sub.example.com/user/123')).toBe(false)
    })

    it('should handle strict mode', () => {
      mockOptions.strict = true
      const regex = uriRegex({ ...mockOptions })
      expect(regex).toBeInstanceOf(RegExp)
      expect(regex.test('test.example.com/user/123')).toBe(false)
      expect(regex.test('test.example.com/user/123/')).toBe(true)

      const regex2 = uriRegex({ ...mockOptions, domain: undefined, path: '/user/:id' })
      expect(regex2.test('/user/123')).toBe(true)
      expect(regex2.test('/user/123/')).toBe(false)
    })
  })

  describe('pathRegex', () => {
    it('should generate a valid path regex', () => {
      const regex = pathRegex(mockOptions)
      expect(regex).toBeInstanceOf(RegExp)
      expect(regex.test('/user/123')).toBe(true)
      expect(regex.test('/user/123/')).toBe(true)
    })

    it('should handle strict mode', () => {
      mockOptions.strict = true
      const regex = pathRegex(mockOptions)
      expect(regex).toBeInstanceOf(RegExp)
      expect(regex.test('/user/123')).toBe(false)
      expect(regex.test('/user/123/')).toBe(true)

      const regex2 = pathRegex({ ...mockOptions, path: '/user/:id' })
      expect(regex2.test('/user/123')).toBe(true)
      expect(regex2.test('/user/123/')).toBe(false)
    })
  })

  describe('domainRegex', () => {
    it('should generate a valid domain regex', () => {
      const regex = domainRegex(mockOptions)
      expect(regex).toBeInstanceOf(RegExp)
      expect(regex?.test('sub.example.com')).toBe(true)
      expect(regex?.test('SUB.example.com')).toBe(true)
    })

    it('should handle strict mode', () => {
      mockOptions.strict = true
      mockOptions.domain = '{sub@domain([A-Z]+)}.example.com'
      const regex = domainRegex(mockOptions)
      expect(regex).toBeInstanceOf(RegExp)
      expect(regex?.test('DOMAIN.example.com')).toBe(true)
      expect(regex?.test('domain.example.com')).toBe(false)
    })

    it('should return undefined if no domain is set', () => {
      mockOptions.domain = undefined
      const regex = domainRegex(mockOptions)
      expect(regex).toBeUndefined()
    })

    it('should take every character of the domain literally, dots included', () => {
      const regex = domainRegex(mockOptions)
      expect(regex?.test('sub.example.com')).toBe(true)
      expect(regex?.test('sub-example.com')).toBe(false)
      expect(regex?.test('subXexample.com')).toBe(false)
      expect(regex?.test('sub.exampleXcom')).toBe(false)

      const literal = domainRegex({ ...mockOptions, domain: 'admin.example.com' })
      expect(literal?.test('admin.example.com')).toBe(true)
      expect(literal?.test('admin-example.com')).toBe(false)
    })

    it('should not read regex syntax in the domain as regex syntax', () => {
      const regex = domainRegex({ ...mockOptions, domain: '{sub}.example.(com|org)' })
      expect(regex?.test('a.example.(com|org)')).toBe(true)
      expect(regex?.test('a.example.com')).toBe(false)
    })

    it('should accept any port when the domain names none, and only that one when it does', () => {
      const any = domainRegex(mockOptions)
      expect(any?.test('sub.example.com:3000')).toBe(true)
      expect(any?.test('sub.example.com:')).toBe(false)
      expect(any?.test('sub.example.com:abc')).toBe(false)
      expect(any?.test('sub.example.com:3000:3000')).toBe(false)
      expect(any?.test('sub.example.com.evil.test:3000')).toBe(false)

      const pinned = domainRegex({ ...mockOptions, domain: '{sub}.localhost:3000' })
      expect(pinned?.test('a.localhost:3000')).toBe(true)
      expect(pinned?.test('a.localhost:4000')).toBe(false)
      expect(pinned?.test('a.localhost')).toBe(false)
    })

    it('should write the optional port as `(?::\\d+)?`, once, after a host that names no port', () => {
      expect(domainRegex({ ...mockOptions, domain: 'example.com' })?.source).toBe(String.raw`^example\.com(?::\d+)?$`)
      expect(domainRegex({ ...mockOptions, domain: 'example.com:3000' })?.source).toBe(String.raw`^example\.com:3000$`)
    })
  })

  describe('buildDomainPattern', () => {
    it('should build a valid optional domain pattern', () => {
      const constraint: Partial<RouteSegmentConstraint> = {
        param: 'sub',
        rule: /\w+/,
        suffix: '.example.com',
        optional: true
      }
      const pattern = buildDomainPattern(constraint)
      expect(pattern).toBe('(\\w+)?\\.example\\.com')
    })

    it('should return the suffix, as a literal host, if param is undefined', () => {
      const constraint: Partial<RouteSegmentConstraint> = {
        suffix: '.example.com'
      }
      const pattern = buildDomainPattern(constraint)
      expect(pattern).toBe('\\.example\\.com')
    })

    it('should return nothing if there is neither a param nor a suffix', () => {
      expect(buildDomainPattern({})).toBeUndefined()
      expect(buildDomainPattern()).toBeUndefined()
    })

    it('should leave the port of a suffix that names one as it is (the optional port is added by the regex)', () => {
      expect(buildDomainPattern({ suffix: 'localhost:3000' })).toBe('localhost:3000')
    })

    it('should put a backslash in front of every regex metacharacter of a literal host, and only there', () => {
      // The characters are written out so the exact source is pinned, not just what it happens to match.
      const suffix = String.raw`a.b$c(d)[e]|f*g+h?i^j{2}k\l-m`
      const expected = String.raw`a\.b\$c\(d\)\[e\]\|f\*g\+h\?i\^j\{2\}k\\l-m`

      expect(buildDomainPattern({ suffix })).toBe(expected)
      expect(new RegExp(`^${expected}$`).test(suffix)).toBe(true)
    })
  })

  describe('buildSegmentPattern', () => {
    it('should build a segment pattern with prefix and quantifier', () => {
      const constraint: Partial<RouteSegmentConstraint> = {
        param: 'id',
        prefix: 'user'
      }
      expect(buildSegmentPattern({ ...constraint, rule: /\d/ })).toBe('/user(\\d)')
      expect(buildSegmentPattern({ ...constraint, rule: /\d?/, quantifier: '?' })).toBe('/user(\\d?)?')
      expect(buildSegmentPattern({ ...constraint, rule: /\d+/, quantifier: '+' })).toBe('/user((?:\\d+)(?:/(?:\\d+))*)')
      expect(buildSegmentPattern({ ...constraint, rule: /\d*/, quantifier: '*' })).toBe('/user((?:\\d*)(?:/(?:\\d*))*)?')
    })

    it('should build a segment pattern without prefix and with quantifier', () => {
      const constraint: Partial<RouteSegmentConstraint> = {
        param: 'id'
      }
      expect(buildSegmentPattern({ ...constraint, rule: /\d/ })).toBe('/(\\d)')
      expect(buildSegmentPattern({ ...constraint, rule: /\d?/, quantifier: '?' })).toBe('(?:/(\\d?))?')
      expect(buildSegmentPattern({ ...constraint, rule: /\d+/, quantifier: '+' })).toBe('/((?:\\d+)(?:/(?:\\d+))*)')
      expect(buildSegmentPattern({ ...constraint, rule: /\d*/, quantifier: '*' })).toBe('(?:/((?:\\d*)(?:/(?:\\d*))*))?')
    })

    it('should return static segment if param is undefined', () => {
      const constraint: Partial<RouteSegmentConstraint> = {
        match: 'static'
      }
      const pattern = buildSegmentPattern(constraint)
      expect(pattern).toBe('/static')
    })

    it('should return default segment pattern', () => {
      const pattern = buildSegmentPattern()
      expect(pattern).toBe('/')
    })
  })

  describe('uriConstraints', () => {
    it('should return an array of constraints', () => {
      const constraints = uriConstraints(mockOptions)
      expect(constraints).toBeInstanceOf(Array)
      expect(constraints.length).toBeGreaterThan(0)
    })
  })

  describe('getDomainConstraints', () => {
    it('should extract optional domain constraints from options', () => {
      mockOptions.domain = '{sub@domain(\\w+)?=test}.example.com'
      const constraint = getDomainConstraints(mockOptions)
      expect(constraint).toBeDefined()
      expect(constraint?.rule).toBe('\\w+')
      expect(constraint?.param).toBe('sub')
      expect(constraint?.optional).toBe(true)
      expect(constraint?.alias).toBe('domain')
      expect(constraint?.default).toBe('test')
      expect(constraint?.suffix).toBe('.example.com')
    })

    it('should extract mandatory domain constraints from options', () => {
      mockOptions.domain = '{sub@domain(\\w+)+=test}.example.com'
      const constraint2 = getDomainConstraints(mockOptions)
      expect(constraint2).toBeDefined()
      expect(constraint2?.rule).toBe('\\w+')
      expect(constraint2?.param).toBe('sub')
      expect(constraint2?.optional).toBe(false)
      expect(constraint2?.alias).toBe('domain')
      expect(constraint2?.default).toBe('test')
      expect(constraint2?.suffix).toBe('.example.com')
    })

    it('should return undefined if domain is not set', () => {
      mockOptions.domain = undefined
      const constraint = getDomainConstraints(mockOptions)
      expect(constraint).toBeUndefined()
    })
  })

  describe('getSegmentsConstraints', () => {
    it('should extract optional segment constraints from path', () => {
      mockOptions.path = '/user/user-:id@username(\\w+)?=unknown'
      const constraints = getSegmentsConstraints(mockOptions)
      expect(constraints).toBeInstanceOf(Array)
      expect(constraints.length).toBe(2)
      expect(constraints[1].param).toBe('id')
      expect(constraints[1]?.rule).toBe('\\w+')
      expect(constraints[1]?.optional).toBe(true)
      expect(constraints[1]?.prefix).toBe('user-')
      expect(constraints[1]?.alias).toBe('username')
      expect(constraints[1]?.default).toBe('unknown')
    })

    it('should extract required segment constraints from path', () => {
      mockOptions.path = '/user/user-{id@username(\\w+)=unknown}'
      const constraints = getSegmentsConstraints(mockOptions)
      expect(constraints).toBeInstanceOf(Array)
      expect(constraints.length).toBe(2)
      expect(constraints[1].param).toBe('id')
      expect(constraints[1]?.rule).toBe('\\w+')
      expect(constraints[1]?.optional).toBe(false)
      expect(constraints[1]?.prefix).toBe('user-')
      expect(constraints[1]?.alias).toBe('username')
      expect(constraints[1]?.default).toBe('unknown')
    })

    it('should return an array with the second index undefined when dynamic path is invalid', () => {
      mockOptions.path = '/user/user-id@username(\\w+)=unknown}'
      const constraints = getSegmentsConstraints(mockOptions)
      expect(constraints).toBeInstanceOf(Array)
      expect(constraints.length).toBe(1)
    })

    it('should return an empty array for an empty path', () => {
      mockOptions.path = ''
      const constraints = getSegmentsConstraints(mockOptions)
      expect(constraints).toBeInstanceOf(Array)
      expect(constraints.length).toBe(0)
    })
  })
})
