import { JSX } from 'react'

/** The contexts a scene can draw. */
export type SceneKind = 'node' | 'lambda' | 'edge' | 'browser' | 'mobile' | 'cli' | 'agent'

interface SceneProps {
  /** What the picture shows, for assistive technology. */
  label: string
}

const NodeScene = ({ label }: SceneProps): JSX.Element => (
  <svg viewBox='0 0 380 300' role='img' aria-label={label} style={{ display: 'block', width: '100%', height: 'auto' }}>
    <rect x='16' y='16' width='348' height='268' rx='18' className='card-bg' />
    <rect x='34' y='34' width='56' height='20' rx='10' className='inp-e' style={{ stroke: 'var(--cuivre)' }} />
    <circle cx='48' cy='44' r='6' className='l-c' />
    <path d='M45.48 44.12L47.4 46.04L50.76 42.08' fill='none' stroke='var(--bg)' strokeWidth='1.6' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='58' y='41' width='24' height='5' rx='2.5' className='l-s' />
    <g transform='translate(336 44)' className='ic'>
      <rect x='-10' y='-11' width='20' height='9' rx='2.5' />
      <rect x='-10' y='2' width='20' height='9' rx='2.5' />
      <path d='M-6 -6.5h.01M-6 6.5h.01' />
    </g>
    <rect x='100' y='41' width='90' height='5' rx='2.5' className='l-g' />
    <rect x='34' y='70' width='110' height='4' rx='2' className='l-g' />
    <rect x='34' y='80' width='80' height='4' rx='2' className='l-f' />
    <rect x='34' y='98' width='312' height='168' rx='12' className='row-bg' />
    <path d='M52 118c-8 0-10 4-10 10v26c0 6-2 9-6 9c4 0 6 3 6 9v26c0 6 2 10 10 10' className='ic-c' fill='none' />
    <rect x='66' y='120' width='56' height='6' rx='3' className='l-c' />
    <rect x='140' y='120' width='90' height='6' rx='3' className='l-s' />
    <rect x='66' y='148' width='64' height='6' rx='3' className='l-c' />
    <rect x='140' y='148' width='127' height='6' rx='3' className='l-s' />
    <rect x='66' y='176' width='72' height='6' rx='3' className='l-c' />
    <rect x='140' y='176' width='104' height='6' rx='3' className='l-s' />
    <rect x='66' y='204' width='56' height='6' rx='3' className='l-c' />
    <rect x='140' y='204' width='141' height='6' rx='3' className='l-s' />
    <rect x='66' y='232' width='64' height='6' rx='3' className='l-c' />
    <rect x='140' y='232' width='118' height='6' rx='3' className='l-s' />
  </svg>
)

const LambdaScene = ({ label }: SceneProps): JSX.Element => (
  <svg viewBox='0 0 380 300' role='img' aria-label={label} style={{ display: 'block', width: '100%', height: 'auto' }}>
    <rect x='16' y='16' width='348' height='268' rx='20' className='dash-box' />
    <circle cx='46' cy='44' r='16' className='row-bg' />
    <g transform='translate(46 44)' className='ic'>
      <path d='M-7 -10L7 10' />
      <path d='M0.4 -0.6L-7 10' />
    </g>
    <rect x='72' y='40' width='80' height='6' rx='3' className='l-g' />
    <rect x='34' y='72' width='312' height='86' rx='14' className='card-bg' />
    <rect x='50' y='88' width='50' height='5' rx='2.5' className='l-r' />
    <path d='M50 112c-5 0-6 2-6 6v6c0 3-1 5-4 5c3 0 4 2 4 5v6c0 4 1 6 6 6' className='ic-c' fill='none' transform='translate(0 -4)' />
    <rect x='68' y='104' width='50' height='5' rx='2.5' className='l-c' />
    <rect x='134' y='104' width='100' height='5' rx='2.5' className='l-s' />
    <rect x='68' y='120' width='58' height='5' rx='2.5' className='l-c' />
    <rect x='134' y='120' width='114' height='5' rx='2.5' className='l-s' />
    <rect x='68' y='136' width='66' height='5' rx='2.5' className='l-c' />
    <rect x='134' y='136' width='128' height='5' rx='2.5' className='l-s' />
    <path d='M190 164V190' className='thr' />
    <path d='M184 184l6 8l6-8' className='ic-r' fill='none' />
    <rect x='34' y='200' width='312' height='72' rx='14' className='card-bg' />
    <circle cx='56' cy='224' r='8' className='l-c' />
    <path d='M52.64 224.16L55.2 226.72L59.68 221.44' fill='none' stroke='var(--bg)' strokeWidth='2.1' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='74' y='216' width='70' height='6' rx='3' className='l-s' />
    <rect x='74' y='230' width='110' height='5' rx='2.5' className='l-g' />
    <rect x='74' y='246' width='150' height='5' rx='2.5' className='l-f' />
  </svg>
)

const EdgeScene = ({ label }: SceneProps): JSX.Element => (
  <svg viewBox='0 0 380 300' role='img' aria-label={label} style={{ display: 'block', width: '100%', height: 'auto' }}>
    <circle cx='190' cy='150' r='120' className='bk' />
    <rect x='18' y='92' width='132' height='112' rx='16' className='card-bg' />
    <rect x='34' y='110' width='50' height='5' rx='2.5' className='l-r' />
    <rect x='34' y='128' width='90' height='6' rx='3' className='l-s' />
    <rect x='34' y='144' width='64' height='5' rx='2.5' className='l-g' />
    <rect x='34' y='164' width='80' height='5' rx='2.5' className='l-f' />
    <rect x='34' y='178' width='100' height='5' rx='2.5' className='l-f' />
    <rect x='230' y='92' width='132' height='112' rx='16' className='card-bg' />
    <circle cx='250' cy='112' r='8' className='l-c' />
    <path d='M246.64 112.16L249.2 114.72L253.68 109.44' fill='none' stroke='var(--bg)' strokeWidth='2.1' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='266' y='108' width='50' height='6' rx='3' className='l-s' />
    <rect x='246' y='134' width='100' height='5' rx='2.5' className='l-g' />
    <rect x='246' y='150' width='84' height='5' rx='2.5' className='l-g' />
    <rect x='246' y='166' width='92' height='5' rx='2.5' className='l-f' />
    <path d='M150 148H230' className='thr-s' />
    <path d='M150 148H230' className='thr fl' />
    <circle cx='190' cy='148' r='19' className='lp-node' />
    <g transform='translate(190 148)' className='ic-r'>
      <path d='M2.5 -11L-6 1.5H0L-2.5 11L6 -1.5H0Z' />
    </g>
    <circle cx='44.7' cy='266.1' r='3.5' className='sp-r' opacity='1' />
    <circle cx='59.5' cy='256.3' r='2.4' className='sp-g' opacity='0.6' />
    <circle cx='83.3' cy='247.9' r='2.4' className='sp-g' opacity='0.6' />
    <circle cx='114.5' cy='241.4' r='3.5' className='sp-r' opacity='1' />
    <circle cx='150.9' cy='237.4' r='2.4' className='sp-g' opacity='0.6' />
    <circle cx='190' cy='236' r='2.4' className='sp-g' opacity='0.6' />
    <circle cx='229.1' cy='237.4' r='3.5' className='sp-r' opacity='1' />
    <circle cx='265.5' cy='241.4' r='2.4' className='sp-g' opacity='0.6' />
    <circle cx='296.7' cy='247.9' r='2.4' className='sp-g' opacity='0.6' />
    <circle cx='320.5' cy='256.3' r='3.5' className='sp-r' opacity='1' />
    <circle cx='335.3' cy='266.1' r='2.4' className='sp-g' opacity='0.6' />
  </svg>
)

const BrowserScene = ({ label }: SceneProps): JSX.Element => (
  <svg viewBox='0 0 380 300' role='img' aria-label={label} style={{ display: 'block', width: '100%', height: 'auto' }}>
    <rect x='16' y='16' width='348' height='268' rx='16' className='w-body' />
    <path d='M16 46V32A16 16 0 0 1 32 16H348A16 16 0 0 1 364 32V46Z' className='w-bar' />
    <line x1='16' y1='46' x2='364' y2='46' className='w-ln' />
    <circle cx='32' cy='31' r='4' className='dd1' />
    <circle cx='46' cy='31' r='4' className='dd2' />
    <circle cx='60' cy='31' r='4' className='dd3' />
    <rect x='16' y='16' width='348' height='268' rx='16' className='w-out' />
    <rect x='56' y='23' width='220' height='16' rx='8' className='row-bg' />
    <rect x='36' y='62' width='120' height='9' rx='4.5' className='l-s' />
    <rect x='268' y='56' width='76' height='22' rx='11' className='l-s' />
    <rect x='282' y='64' width='48' height='6' rx='3' className='l-b' />
    <rect x='34' y='94' width='312' height='32' rx='10' className='row-bg' />
    <circle cx='52' cy='110' r='7' className='l-c' />
    <path d='M49.06 110.14L51.3 112.38L55.22 107.76' fill='none' stroke='var(--bg)' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='70' y='104' width='156' height='6' rx='3' className='l-s' />
    <rect x='70' y='115' width='87' height='4' rx='2' className='l-g' />
    <rect x='34' y='138' width='312' height='32' rx='10' className='row-bg' />
    <circle cx='52' cy='154' r='7' className='l-c' />
    <path d='M49.06 154.14L51.3 156.38L55.22 151.76' fill='none' stroke='var(--bg)' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='70' y='148' width='140' height='6' rx='3' className='l-s' />
    <rect x='70' y='159' width='87' height='4' rx='2' className='l-g' />
    <rect x='34' y='182' width='312' height='32' rx='10' className='row-bg' />
    <circle cx='52' cy='198' r='7' className='l-c' />
    <path d='M49.06 198.14L51.3 200.38L55.22 195.76' fill='none' stroke='var(--bg)' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='70' y='192' width='125' height='6' rx='3' className='l-s' />
    <rect x='70' y='203' width='87' height='4' rx='2' className='l-g' />
    <rect x='34' y='226' width='312' height='32' rx='10' className='row-bg' />
    <circle cx='52' cy='242' r='7' className='l-f' />
    <path d='M49.06 242.14L51.3 244.38L55.22 239.76' fill='none' stroke='var(--bg)' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='70' y='236' width='109' height='6' rx='3' className='l-s' />
    <rect x='70' y='247' width='87' height='4' rx='2' className='l-g' />
  </svg>
)

const MobileScene = ({ label }: SceneProps): JSX.Element => (
  <svg viewBox='0 0 380 300' role='img' aria-label={label} style={{ display: 'block', width: '100%', height: 'auto' }}>
    <circle cx='190' cy='150' r='124' className='bk' />
    <rect x='110' y='6' width='160' height='288' rx='30' className='card-bg' style={{ strokeWidth: '2' }} />
    <rect x='164' y='16' width='52' height='7' rx='3.5' className='l-f' />
    <rect x='128' y='40' width='70' height='8' rx='4' className='l-s' />
    <circle cx='248' cy='44' r='8' fill='url(#bz)' />
    <rect x='124' y='64' width='132' height='32' rx='10' className='row-bg' />
    <circle cx='142' cy='80' r='7' className='l-c' />
    <path d='M139.06 80.14L141.3 82.38L145.22 77.76' fill='none' stroke='var(--bg)' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='160' y='74' width='66' height='6' rx='3' className='l-s' />
    <rect x='160' y='85' width='37' height='4' rx='2' className='l-g' />
    <rect x='124' y='104' width='132' height='32' rx='10' className='row-bg' />
    <circle cx='142' cy='120' r='7' className='l-c' />
    <path d='M139.06 120.14L141.3 122.38L145.22 117.76' fill='none' stroke='var(--bg)' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='160' y='114' width='59' height='6' rx='3' className='l-s' />
    <rect x='160' y='125' width='37' height='4' rx='2' className='l-g' />
    <rect x='124' y='144' width='132' height='32' rx='10' className='row-bg' />
    <circle cx='142' cy='160' r='7' className='l-c' />
    <path d='M139.06 160.14L141.3 162.38L145.22 157.76' fill='none' stroke='var(--bg)' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='160' y='154' width='53' height='6' rx='3' className='l-s' />
    <rect x='160' y='165' width='37' height='4' rx='2' className='l-g' />
    <rect x='124' y='184' width='132' height='32' rx='10' className='row-bg' />
    <circle cx='142' cy='200' r='7' className='l-c' />
    <path d='M139.06 200.14L141.3 202.38L145.22 197.76' fill='none' stroke='var(--bg)' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='160' y='194' width='46' height='6' rx='3' className='l-s' />
    <rect x='160' y='205' width='37' height='4' rx='2' className='l-g' />
    <rect x='124' y='224' width='132' height='32' rx='10' className='row-bg' />
    <circle cx='142' cy='240' r='7' className='l-f' />
    <path d='M139.06 240.14L141.3 242.38L145.22 237.76' fill='none' stroke='var(--bg)' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='160' y='234' width='40' height='6' rx='3' className='l-s' />
    <rect x='160' y='245' width='37' height='4' rx='2' className='l-g' />
    <circle cx='148' cy='272' r='5' className='sp-r' opacity='1' />
    <circle cx='176' cy='272' r='4' className='sp-g' opacity='0.6' />
    <circle cx='204' cy='272' r='4' className='sp-g' opacity='0.6' />
    <circle cx='232' cy='272' r='4' className='sp-g' opacity='0.6' />
  </svg>
)

const CliScene = ({ label }: SceneProps): JSX.Element => (
  <svg viewBox='0 0 380 300' role='img' aria-label={label} style={{ display: 'block', width: '100%', height: 'auto' }}>
    <rect x='16' y='16' width='348' height='268' rx='18' className='lp-term' />
    <circle cx='38' cy='36' r='4' className='dd1' />
    <circle cx='52' cy='36' r='4' className='dd2' />
    <circle cx='66' cy='36' r='4' className='dd3' />
    <path d='M36 70l9 7l-9 7' className='ic-r' fill='none' />
    <rect x='56' y='74' width='100' height='7' rx='3.5' className='l-c' />
    <rect x='164' y='74' width='60' height='7' rx='3.5' className='l-g' />
    <rect x='36' y='106' width='70' height='5' rx='2.5' className='l-r' />
    <rect x='150' y='106' width='60' height='5' rx='2.5' className='l-r' />
    <rect x='250' y='106' width='50' height='5' rx='2.5' className='l-r' />
    <rect x='36' y='128' width='84' height='6' rx='3' className='l-s' />
    <rect x='150' y='128' width='40' height='6' rx='3' className='l-g' />
    <rect x='250' y='128' width='30' height='6' rx='3' className='l-c' />
    <rect x='36' y='152' width='70' height='6' rx='3' className='l-s' />
    <rect x='150' y='152' width='53' height='6' rx='3' className='l-g' />
    <rect x='250' y='152' width='37' height='6' rx='3' className='l-c' />
    <rect x='36' y='176' width='84' height='6' rx='3' className='l-s' />
    <rect x='150' y='176' width='66' height='6' rx='3' className='l-g' />
    <rect x='250' y='176' width='44' height='6' rx='3' className='l-c' />
    <rect x='36' y='200' width='70' height='6' rx='3' className='l-s' />
    <rect x='150' y='200' width='49' height='6' rx='3' className='l-g' />
    <rect x='250' y='200' width='31' height='6' rx='3' className='l-c' />
    <rect x='36' y='224' width='84' height='6' rx='3' className='l-s' />
    <rect x='150' y='224' width='62' height='6' rx='3' className='l-g' />
    <rect x='250' y='224' width='38' height='6' rx='3' className='l-f' />
    <path d='M36 256l9 7l-9 7' className='ic-r' fill='none' />
    <rect x='56' y='256' width='9' height='15' className='l-r blink' />
  </svg>
)

const AgentScene = ({ label }: SceneProps): JSX.Element => (
  <svg viewBox='0 0 380 300' role='img' aria-label={label} style={{ display: 'block', width: '100%', height: 'auto' }}>
    <rect x='16' y='16' width='348' height='268' rx='16' className='w-body' />
    <path d='M16 46V32A16 16 0 0 1 32 16H348A16 16 0 0 1 364 32V46Z' className='w-bar' />
    <line x1='16' y1='46' x2='364' y2='46' className='w-ln' />
    <circle cx='32' cy='31' r='4' className='dd1' />
    <circle cx='46' cy='31' r='4' className='dd2' />
    <circle cx='60' cy='31' r='4' className='dd3' />
    <rect x='16' y='16' width='348' height='268' rx='16' className='w-out' />
    <rect x='150' y='52' width='196' height='40' rx='14' className='row-bg' />
    <rect x='166' y='64' width='150' height='6' rx='3' className='l-s' />
    <rect x='166' y='76' width='100' height='5' rx='2.5' className='l-g' />
    <circle cx='38' cy='114' r='11' fill='url(#bz)' />
    <rect x='60' y='100' width='286' height='64' rx='14' className='card-bg' />
    <g transform='translate(84 132)' className='ic-c'>
      <path d='M-3.5 -11V-4M3.5 -11V-4M-7 -4H7V1A7 7 0 0 1 -7 1ZM0 8V11' />
    </g>
    <rect x='106' y='116' width='90' height='6' rx='3' className='l-r' />
    <rect x='106' y='130' width='150' height='6' rx='3' className='l-s' />
    <rect x='106' y='144' width='110' height='5' rx='2.5' className='l-g' />
    <path d='M203 170V186' className='thr' />
    <path d='M197 180l6 8l6-8' className='ic-r' fill='none' />
    <rect x='60' y='196' width='286' height='74' rx='14' className='card-bg' />
    <circle cx='80' cy='216' r='8' className='l-c' />
    <path d='M76.64 216.16L79.2 218.72L83.68 213.44' fill='none' stroke='var(--bg)' strokeWidth='2.1' strokeLinecap='round' strokeLinejoin='round' />
    <rect x='98' y='212' width='70' height='6' rx='3' className='l-s' />
    <rect x='98' y='230' width='150' height='5' rx='2.5' className='l-g' />
    <rect x='98' y='244' width='120' height='5' rx='2.5' className='l-g' />
  </svg>
)

const SCENES: Readonly<Record<SceneKind, (props: SceneProps) => JSX.Element>> = {
  node: NodeScene,
  lambda: LambdaScene,
  edge: EdgeScene,
  browser: BrowserScene,
  mobile: MobileScene,
  cli: CliScene,
  agent: AgentScene
}

export interface ResolutionSceneProps extends SceneProps {
  kind: SceneKind
}

/**
 * What comes out when the domain meets a context: the same task list, as a response, a Lambda event, a page, a phone screen,
 * a terminal or an agent's tool result. Drawn as placeholder lines, so it says nothing in any language.
 */
export function ResolutionScene ({ kind, label }: ResolutionSceneProps): JSX.Element {
  const Scene = SCENES[kind]
  return <Scene label={label} />
}
