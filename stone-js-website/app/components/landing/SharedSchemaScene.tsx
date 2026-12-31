import { JSX } from 'react'

/**
 * An isometric scene of one rule shared: a screen on the left, a stack of server slabs on the right, and one stone obelisk
 * between them carrying a single schema. Drawn with the landing's iso classes and its `#blur6` filter.
 */
export function SharedSchemaScene ({ label }: { label: string }): JSX.Element {
  return (
    <svg viewBox='0 -40 600 440' role='img' aria-label={label} style={{ display: 'block', width: '100%', height: 'auto' }}>
      <polygon points='72.8,178 349.9,338 349.9,322 72.8,162' className='pl' />
      <polygon points='523.1,238 349.9,338 349.9,322 523.1,222' className='pr' />
      <polygon points='246,62 523.1,222 349.9,322 72.8,162' className='pt' />
      <path d='M280.6,82L107.4,182' className='igrid' />
      <path d='M315.3,102L142.1,202' className='igrid' />
      <path d='M349.9,122L176.7,222' className='igrid' />
      <path d='M384.6,142L211.4,242' className='igrid' />
      <path d='M419.2,162L246,262' className='igrid' />
      <path d='M453.8,182L280.6,282' className='igrid' />
      <path d='M488.5,202L315.3,302' className='igrid' />
      <path d='M211.4,82L488.5,242' className='igrid' />
      <path d='M176.7,102L453.8,262' className='igrid' />
      <path d='M142.1,122L419.2,282' className='igrid' />
      <path d='M107.4,142L384.6,302' className='igrid' />
      <path d='M214.8,120L270.2,152L249.5,164L285.8,185' className='ivein-g' />
      <path d='M214.8,120L270.2,152L249.5,164L285.8,185' className='ivein' />
      <path d='M214.8,120L270.2,152L249.5,164L285.8,185' className='ivein fl' style={{ strokeWidth: '2', stroke: '#FFC46B' }} />
      <path d='M317,203L353.4,224' className='ivein-g' />
      <path d='M317,203L353.4,224' className='ivein' />
      <path d='M317,203L353.4,224' className='ivein fl' style={{ strokeWidth: '2', stroke: '#FFC46B' }} />
      <polygon points='149,140 157.7,145 157.7,49 149,44' className='bl' />
      <polygon points='254.7,89 157.7,145 157.7,49 254.7,-7' className='br' />
      <polygon points='246,-12 254.7,-7 157.7,49 149,44' className='bt' />
      <polygon points='248.8,9.8 163.5,59.1 163.5,52.4 248.8,3.1' className='fl-g' />
      <polygon points='248.8,27.1 206.2,51.7 206.2,44 248.8,19.4' className='fl-s' />
      <polygon points='248.8,42.4 163.5,91.7 163.5,84 248.8,34.8' className='fl-k' />
      <polygon points='245,42.8 211,62.4 211,58.5 245,38.9' className='fl-g' />
      <polygon points='177.1,83.9 167.4,89.5 167.4,81.8 177.1,76.2' className='fl-c' />
      <polygon points='248.8,58.8 163.5,108 163.5,100.4 248.8,51.1' className='fl-k' />
      <polygon points='245,59.1 211,78.7 211,74.8 245,55.2' className='fl-g' />
      <polygon points='177.1,100.2 167.4,105.8 167.4,98.1 177.1,92.5' className='fl-c' />
      <polygon points='248.8,75.1 163.5,124.4 163.5,116.7 248.8,67.4' className='fl-k' />
      <polygon points='245,75.4 211,95 211,91.2 245,71.6' className='fl-g' />
      <polygon points='177.1,116.5 167.4,122.1 167.4,114.4 177.1,108.8' className='fl-r' />
      <polygon points='323.9,243 388,280 388,261 323.9,224' className='bl' />
      <polygon points='452.1,243 388,280 388,261 452.1,224' className='br' />
      <polygon points='388,187 452.1,224 388,261 323.9,224' className='bt' />
      <polygon points='330.4,239.9 335.5,242.8 335.5,237.1 330.4,234.2' className='fl-r' />
      <polygon points='341.9,245.4 366.2,259.4 366.2,256 341.9,242' className='fl-g' />
      <polygon points='323.9,219 388,256 388,237 323.9,200' className='bl' />
      <polygon points='452.1,219 388,256 388,237 452.1,200' className='br' />
      <polygon points='388,163 452.1,200 388,237 323.9,200' className='bt' />
      <polygon points='330.4,215.9 335.5,218.8 335.5,213.1 330.4,210.2' className='fl-r' />
      <polygon points='341.9,221.4 366.2,235.4 366.2,232 341.9,218' className='fl-g' />
      <polygon points='323.9,195 388,232 388,213 323.9,176' className='bl' />
      <polygon points='452.1,195 388,232 388,213 452.1,176' className='br' />
      <polygon points='388,139 452.1,176 388,213 323.9,176' className='bt' />
      <polygon points='330.4,191.9 335.5,194.8 335.5,189.1 330.4,186.2' className='fl-r' />
      <polygon points='341.9,197.4 366.2,211.4 366.2,208 341.9,194' className='fl-g' />
      <polygon points='323.9,171 388,208 388,189 323.9,152' className='bl' />
      <polygon points='452.1,171 388,208 388,189 452.1,152' className='br' />
      <polygon points='388,115 452.1,152 388,189 323.9,152' className='bt' />
      <polygon points='330.4,167.9 335.5,170.8 335.5,165.1 330.4,162.2' className='fl-r' />
      <polygon points='341.9,173.4 366.2,187.4 366.2,184 341.9,170' className='fl-g' />
      <polygon points='270.2,194 301.4,212 301.4,94 270.2,76' className='bl' />
      <polygon points='332.6,194 301.4,212 301.4,94 332.6,76' className='br' />
      <polygon points='301.4,58 332.6,76 301.4,94 270.2,76' className='bt' />
      <polygon points='283.3,201.6 288.3,204.4 288.3,86.4 283.3,83.6' className='fl-v' />
      <polygon points='319.5,201.6 314.5,204.4 314.5,86.4 319.5,83.6' className='fl-v' />
      <polygon points='275.2,123.7 280.8,127 280.8,122.2 275.2,119' className='fl-c' />
      <polygon points='275.2,137.9 285.8,144 285.8,139.3 275.2,133.2' className='fl-g' />
      <polygon points='275.2,152 282.7,156.4 282.7,151.6 275.2,147.3' className='fl-g' />
      <circle cx='301.4256256' cy='70' r='26' fill='#FF6B2B' opacity='.55' filter='url(#blur6)' className='lp-halo' />
      <polygon points='280.6,76 301.4,88 301.4,78 280.6,66' className='kl' />
      <polygon points='322.2,76 301.4,88 301.4,78 322.2,66' className='kr' />
      <polygon points='301.4,54 322.2,66 301.4,78 280.6,66' className='kt' />
      <circle cx='398.7' cy='255' r='1.4' className='sp-g' opacity='0.3' />
      <circle cx='347.9' cy='237.6' r='1.7' className='sp-g' opacity='0.4' />
      <circle cx='445.5' cy='244.4' r='2.1' className='sp-r' opacity='0.5' />
      <circle cx='196.2' cy='295.9' r='1.5' className='sp-g' opacity='0.6' />
      <circle cx='171.9' cy='6.3' r='2.3' className='sp-r' opacity='0.4' />
      <circle cx='104.1' cy='155.1' r='2.6' className='sp-r' opacity='0.3' />
      <circle cx='481.3' cy='104.6' r='1.7' className='sp-g' opacity='0.4' />
      <circle cx='240.8' cy='71.7' r='2.4' className='sp-g' opacity='0.7' />
      <circle cx='306' cy='265.7' r='2' className='sp-r' opacity='0.6' />
      <circle cx='340.4' cy='104' r='2.2' className='sp-g' opacity='0.3' />
      <circle cx='524.6' cy='112.7' r='1.6' className='sp-g' opacity='0.4' />
      <circle cx='131.1' cy='275.1' r='1.4' className='sp-g' opacity='0.3' />
      <circle cx='222.6' cy='250.3' r='1.5' className='sp-g' opacity='0.3' />
      <circle cx='81.6' cy='242.5' r='1.8' className='sp-r' opacity='0.7' />
      <circle cx='65.8' cy='242.5' r='2.5' className='sp-r' opacity='0.5' />
      <circle cx='485.4' cy='279.4' r='1.9' className='sp-g' opacity='0.6' />
      <circle cx='320.9' cy='36.3' r='1.5' className='sp-g' opacity='0.3' />
      <circle cx='171.1' cy='253.1' r='1.2' className='sp-r' opacity='0.4' />
      <path d='M530 80Q530 90 540 90Q530 90 530 100Q530 90 520 90Q530 90 530 80Z' className='sp-r' />
      <path d='M60 321Q60 330 69 330Q60 330 60 339Q60 330 51 330Q60 330 60 321Z' className='sp-c' />
    </svg>
  )
}
