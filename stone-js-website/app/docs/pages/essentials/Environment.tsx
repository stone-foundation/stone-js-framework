import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, Principle, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/essentials/environment'

const PIN_DECL = `
import { Configuration, Environment, IBlueprint } from '@stone-js/core'

@Configuration()
export class EnvironmentConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint.set('stone.env', Environment.Production)   // wins over the command, stone dev included
  }
}
`

const PIN_IMP = `
import { defineConfig, Environment, IBlueprint } from '@stone-js/core'

export const EnvironmentConfiguration = defineConfig((blueprint: IBlueprint) => {
  blueprint.set('stone.env', Environment.Production)   // wins over the command, stone dev included
})
`

const OBJECT_FORMAT = `import { getArray, getObject } from '@stone-js/env'

// ALLOWED_ORIGINS=https://a.example,https://b.example
getArray('ALLOWED_ORIGINS')
// ['https://a.example', 'https://b.example']

// UPSTREAM=url:https://api.example.org:8080,retries:3,port:0,debug:true,prefix:
getObject('UPSTREAM')
// { url: 'https://api.example.org:8080', retries: 3, port: 0, debug: true, prefix: '' }

// UPSTREAM=url:https://api.example.org,retries
getObject('UPSTREAM')
// throws EnvError: Value for UPSTREAM must be a list of key:value pairs, received entry: r***(7 chars)`

const ENUM_CHECK = `import { getEnum } from '@stone-js/env'

// TIER=pro
getEnum('TIER', ['free', 'pro'], 'free')
// 'pro'

// TIER is not set
getEnum('TIER', ['free', 'pro'], 'free')
// 'free'

// TIER=gold
getEnum('TIER', ['free', 'pro'], 'free')
// throws EnvError: Value for TIER must be one of: free,pro. Received: g***(4 chars)

// TIER=
getEnum('TIER', ['free', 'pro'], 'free')
// throws EnvError: Value for TIER must be one of: free,pro. Received: <empty>`

const CACHE = `import { clearCache, getEnum, getString } from '@stone-js/env'

// FEATURE is not set
getString('FEATURE', { default: 'off' })    // 'off'
getString('FEATURE', { optional: false })   // throws EnvError: Value for FEATURE is required.

// Set later, and read again with the same options: still the first answer
process.env.FEATURE = 'on'
getString('FEATURE', { default: 'off' })    // 'off'

clearCache()
getString('FEATURE', { default: 'off' })    // 'on'`

/**
 * Essentials: environment.
 */
@Page(PATH, { layout: 'docs' })
export class Environment implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Environment',
      description: 'Read the environment through typed, validated getters, so a bad value fails loudly at the edge, and learn how stone.env follows the command that runs your app.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Essentials' title='Environment' />
        <Lead>
          The environment is the least trustworthy input an app has: strings, possibly missing,
          possibly malformed. <code>@stone-js/env</code> reads it through typed getters that parse and
          validate, turning a whole class of runtime mysteries into a loud failure at startup.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/env`}</Code>
        <p>
          A separate package, and not every starter ships it: reading the environment is a choice, not
          a tax on an application that has nothing to read. The full starters already depend on it, so
          check before installing twice.
        </p>

        <H2>Typed getters</H2>
        <Principle
          principle={
            <p>
              Reading <code>process.env.X</code> gives you a string or <code>undefined</code>, and
              every caller re-implements parsing and validation. Centralise it: read each value once,
              typed and checked, and fail immediately when it is wrong.
            </p>
          }
          incarnation={
            <p>
              Each getter parses to a type and validates. A required value that is absent or malformed
              throws an <code>EnvError</code> at read time, so misconfiguration is caught at the edge,
              not deep in a handler.
            </p>
          }
        />
        <Code file='app/config.ts'>{`import { getString, getNumber, getBoolean, getUrl, getEnum } from '@stone-js/env'

const dbUrl   = getUrl('DATABASE_URL')                 // throws if absent or not a URL
const pageSize = getNumber('PAGE_SIZE', 20)            // parsed, with a default
const debug   = getBoolean('DEBUG', false)
const region  = getString('REGION', 'eu-west-3')
const tier    = getEnum('TIER', ['free', 'pro'], 'free')`}</Code>

        <H2>The getters</H2>
        <PropsTable nameHeader='Getter' rows={[
          { name: 'getString(key, default?)', type: 'string', desc: 'A required or defaulted string.' },
          { name: 'getNumber(key, default?)', type: 'number', desc: 'Parsed and checked as a number.' },
          { name: 'getBoolean(key, default?)', type: 'boolean', desc: 'Parses true/false/1/0.' },
          { name: 'getUrl(key, default?)', type: 'URL', desc: 'Validates a URL.' },
          { name: 'getEnum(key, values, default?)', type: 'union', desc: 'Restricts to a set of allowed values. A variable that is set must be one of them, with or without a default.' },
          { name: 'getJson(key, default?)', type: 'object', desc: 'Parses a JSON value.' },
          { name: 'getArray(key, options?)', type: 'string[]', desc: 'A list, split on a comma, or on the separator option.' },
          { name: 'getObject(key, options?)', type: 'Record<string, ...>', desc: 'A map of key:value entries. The format is below.' },
          { name: 'getEmail / getHost', type: 'string', desc: 'Validate an email address or a host name.' }
        ]} />

        <H2>Lists and maps</H2>
        <p>
          <code>getArray</code> splits a variable on a comma. <code>getObject</code> reads a map: a list
          of <code>key:value</code> entries joined by the separator (a comma by default, or the
          {' '}<code>separator</code> option). Each entry is cut at its <strong>first</strong> colon, so a
          value may hold colons of its own: <code>a:b:c</code> is the key <code>a</code> with the value
          {' '}<code>b:c</code>, and a URL keeps its scheme and its port.
        </p>
        <Code file='app/config.ts'>{OBJECT_FORMAT}</Code>
        <p>What <code>getObject</code> reads, entry by entry, with spaces around the key and the value trimmed:</p>
        <ul>
          <li><strong>A number</strong> when <code>Number()</code> reads one: <code>3</code>, <code>0.5</code>, and <code>1</code> and <code>0</code>, which stay numbers and are not turned into booleans.</li>
          <li><strong>A boolean</strong> only for <code>true</code> and <code>false</code>, in any case.</li>
          <li><strong>An empty string</strong> for an empty value (<code>prefix:</code>), not <code>0</code>.</li>
          <li><strong>A string</strong> for everything else.</li>
        </ul>
        <p>
          It refuses what is not a list of pairs. An entry with no colon (<code>flag</code>), or the
          empty entry a trailing comma leaves (<code>a:1,</code>), throws an <code>EnvError</code> that
          names the variable and does not repeat the entry. A variable that is not set is refused as
          required unless you give a <code>default</code>; one that is set but empty is refused too.
        </p>

        <H2>Enumerations</H2>
        <p>
          <code>getEnum</code> checks the value against its list, and the default does not change
          that. The default answers a variable that is <strong>not set</strong>; it never excuses a
          value that is set and is not in the list. An empty value (<code>TIER=</code>) is a value
          like any other, so it is refused too, unless the list contains <code>''</code>.
        </p>
        <Code file='app/config.ts'>{ENUM_CHECK}</Code>

        <H2>Reading a variable twice</H2>
        <p>
          A read is memoized for the life of the process. What identifies it is the variable, the getter
          and its options (<code>default</code>, <code>optional</code>, <code>format</code>,
          {' '}<code>enums</code>...), in whatever order you wrote them. The same read twice validates once;
          the same variable read with other options is a <strong>new read</strong>, so a default that
          answered one call never answers another call that requires the variable.
        </p>
        <Code file='app/config.ts'>{CACHE}</Code>
        <p>
          The other side of the cache is that a variable changed after it was read is not read again until
          {' '}<code>clearCache()</code>. A test suite that sets <code>process.env</code> between cases
          calls it first. <code>getEnum</code> works on a copy of the options you pass, so an options object
          you share between calls stays as you wrote it.
        </p>

        <Callout kind='note' title='Read at the edge, inject inward'>
          Read the environment in config or a provider, then feed the results into the Blueprint and
          inject them. Handlers and services should receive resolved values, never read
          <code> process.env</code> themselves, so they stay portable across platforms.
        </Callout>

        <H2>Which environment the app runs in</H2>
        <p>
          <code>stone.env</code> names it on the Blueprint: <code>development</code>,
          {' '}<code>production</code> or <code>test</code>. It defaults to <code>production</code>, so
          an application that says nothing is treated as deployed.
        </p>
        <p>
          The kernel does not decide it. It reads no environment variable, <code>NODE_ENV</code>
          included, because it also runs in a browser and on edge runtimes where there is no such
          thing. The <strong>CLI</strong> knows what is being run, so the CLI supplies the value from
          the command:
        </p>
        <ul>
          <li>
            <code>stone dev</code> (or <code>stone serve</code>) sets <code>stone.env</code> to
            {' '}<code>development</code>.
          </li>
          <li>
            <code>stone build</code> sets nothing: the result keeps the default,
            {' '}<code>production</code>, and the artifact carries no code that decides otherwise.
          </li>
          <li>
            <code>stone preview</code> runs what was already built, and a custom command implies
            nothing either: both keep whatever the build and the application say.
          </li>
        </ul>
        <p>
          <strong>A value your application sets always wins.</strong> The CLI contributes its value as
          a configuration at the lowest priority, <code>ConfigurationPriority.Sources</code>, so every
          application configuration runs after it, whatever order your files are discovered in. To pin
          the environment against the command, in either direction, set it in a configuration:
        </p>
        <CodeTabs file='app/configurations/EnvironmentConfiguration.ts' decl={PIN_DECL} imp={PIN_IMP} />
        <p>
          It works in both directions. A configuration that sets <code>production</code> stays
          {' '}<code>production</code> under <code>stone dev</code>, and one that sets
          {' '}<code>development</code> stays <code>development</code> in a production build, because a
          build adds nothing on top of it.
        </p>

        <Callout kind='note' title='Declared on the application itself'>
          An <code>env</code> passed to <code>@StoneApp</code> or <code>defineStoneApp</code> is merged
          with the framework defaults into a single object, so nothing can tell who set it. It holds
          when it is <code>development</code> or <code>test</code>, because those differ from the
          default. An explicit <code>production</code> there is the same value as the default, and
          {' '}<code>stone dev</code> replaces it with <code>development</code>. When you need production
          under <code>stone dev</code>, pin it in a configuration as above.
        </Callout>

        <SeeAlso links={[
          { title: 'Configuration', path: '/docs/essentials/configuration' },
          { title: 'Service providers', path: '/docs/foundations/providers' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
