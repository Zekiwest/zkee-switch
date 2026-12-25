import fs from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const base = path.dirname(fileURLToPath(import.meta.url))
const read = (name) =>
  fs.readFileSync(path.join(base, 'prototype', name), 'utf8')
const { logo, marks, icons } = JSON.parse(read('art.json'))
const env = JSON.parse(
  fs.readFileSync(path.join(base, 'desktop', 'environment.json'), 'utf8'),
)
const { version, productName } = JSON.parse(
  fs.readFileSync(path.join(base, 'package.json'), 'utf8'),
)
if (env.id !== 'zkee' || env.site !== 'https://zkee.ai' || env.endpoint !== 'https://api.zkee.ai' || productName !== 'ZKee Switch') {
  throw Error('Unexpected production build configuration')
}
marks.workbuddy =
  'data:image/png;base64,' +
  fs.readFileSync(path.join(base, 'assets', 'workbuddy.png')).toString('base64')
const frame = read('frame.html').replace('@@ENV@@', () =>
  JSON.stringify({ ...env, version, productName }),
)
const html = frame
  .replaceAll('@@LOGO@@', logo)
  .replace('@@STYLES@@', () =>
    [read('styles.css'), read('overlay.css'), read('themes.css')].join('\n'),
  )
  .replace('@@ICONS@@', () => icons)
  .replace('@@MARKS@@', () => JSON.stringify(marks))
  .replace('@@LANDSCAPE@@', () => read('landscape.js'))
  .replace('@@APP@@', () =>
    ['workspace', 'pages', 'dialogs', 'actions']
      .map((n) => read(n + '.js'))
      .join('\n'),
  )
  .replace('@@LICENSES@@', () => read('THIRD-PARTY.txt').replaceAll('--', '——'))
fs.writeFileSync(path.join(base, 'Zkee-Switch.html'), html)
console.log('Built Zkee-Switch.html', Buffer.byteLength(html), 'bytes')
const desktop = (name) =>
  fs.readFileSync(path.join(base, 'desktop', name), 'utf8')
const live = frame
  .replace('Zkee Switch · 桌面端交互原型', productName)
  .replaceAll('@@LOGO@@', logo)
  .replace('@@STYLES@@', () =>
    [
      read('styles.css'),
      read('overlay.css'),
      desktop('ui.css'),
      read('themes.css'),
    ].join('\n'),
  )
  .replace('@@ICONS@@', () => icons)
  .replace('@@MARKS@@', () => JSON.stringify(marks))
  .replace('@@LANDSCAPE@@', () => read('landscape.js'))
  .replace('@@APP@@', () =>
    [desktop('ui.js'), desktop('commands.js')].join('\n'),
  )
  .replace('@@LICENSES@@', () => read('THIRD-PARTY.txt').replaceAll('--', '——'))
const normalized = live.replaceAll('\r\n', '\n')
const script = normalized.split('<script>')[1].split('</script>')[0]
const digest = createHash('sha256').update(script).digest('base64')
fs.writeFileSync(
  path.join(base, 'desktop/index.html'),
  normalized.replace(
    "script-src 'unsafe-inline'",
    "script-src 'sha256-" + digest + "'",
  ),
)
