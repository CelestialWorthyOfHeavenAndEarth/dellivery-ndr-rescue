import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
const icons =
  'inbox chart-no-axes-combined circle-help plus chevron-down chevron-right search sliders-horizontal arrow-left message-circle check-check package-check clock-3 refresh-cw send-horizontal user-round headset bot phone-off map-pin wallet calendar-clock package-x package truck timer history x circle-check circle-alert handshake shield-check languages message-square-text smartphone ellipsis waypoints link-2 messages-square database unplug external-link badge-check life-buoy rotate-ccw list-filter panel-right-open clipboard-list check user-round-check flag'.split(
    ' ',
  )
const symbols = icons.map((id) => {
  const svg = readFileSync('node_modules/lucide-static/icons/' + id + '.svg', 'utf8')
  return (
    '<symbol id="' +
    id +
    '" viewBox="0 0 24 24">' +
    svg.split(/<svg[^>]*>/)[1].split('</svg>')[0] +
    '</symbol>'
  )
})
writeFileSync(
  'public/icons.svg',
  '<svg xmlns="http://www.w3.org/2000/svg">' + symbols.join('') + '</svg>',
)
copyFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  'public/inter.woff2',
)
for (const [dir, name] of [
  ['lucide-static', 'lucide'],
  ['@fontsource-variable/inter', 'inter'],
])
  copyFileSync('node_modules/' + dir + '/LICENSE', 'public/' + name + '-license.txt')
