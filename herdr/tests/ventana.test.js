import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../ventana.sh', import.meta.url))

// Stand-ins for `open`, `herdr-app` and `sleep`: no window is opened and nothing waits.
// `$FAKE/pending` is how many `status` calls still fail after `open`.
const FAKES = {
  open: `#!/bin/sh
echo "open $*" >> "$FAKE/log"
[ -e "$FAKE/never-starts" ] || : > "$FAKE/up"
`,
  'herdr-app': `#!/bin/sh
echo "herdr-app[$HERDR_APP_HOME] $*" >> "$FAKE/log"
[ -e "$FAKE/up" ] || exit 1
left=$(cat "$FAKE/pending" 2>/dev/null || echo 0)
[ "$1" = status ] && [ "$left" -gt 0 ] && { echo $((left - 1)) > "$FAKE/pending"; exit 1; }
exit 0
`,
  sleep: `#!/bin/sh
exit 0
`,
}

// The install has its own tests and copies hundreds of images: only the first run uses the real one.
const FAKE_INSTALL = `#!/bin/sh
[ -e "$FAKE/install-fails" ] && exit 1
echo "$HERDR_APP_HOME" >> "$FAKE/installed"
`

// Everything lives in a temporary folder, HOME included, and PATH leaves the real Herdr out.
const sandbox = (t, { realInstall = false } = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'herdr ventana '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const bin = join(root, 'bin')
  mkdirSync(bin)
  for (const [name, text] of Object.entries(FAKES)) writeFileSync(join(bin, name), text, { mode: 0o755 })
  const home = join(root, 'agentes home')
  let script = SCRIPT
  if (!realInstall) {
    script = join(root, 'ventana.sh')
    copyFileSync(SCRIPT, script)
    writeFileSync(join(root, 'install.sh'), FAKE_INSTALL)
  }
  const env = { PATH: `${bin}:/usr/bin:/bin`, HOME: join(root, 'user'), FAKE: root, HERDR_AGENTES_HOME: home }
  const run = (extra = {}) => spawnSync('bash', [script], { env: { ...env, ...extra }, encoding: 'utf8' })
  const log = () => existsSync(join(root, 'log')) ? readFileSync(join(root, 'log'), 'utf8').trim().split('\n') : []

  return { root, home, env, run, log }
}

const json = path => JSON.parse(readFileSync(path, 'utf8'))
const switchCall = home => `herdr-app[${home}] do layout.switch {"name":"agentes"}`

test('the first run installs the mod in its own folder, opens a window and shows the farm', t => {
  const { home, run, log } = sandbox(t, { realInstall: true })

  const result = run()

  assert.equal(result.status, 0, result.stderr)
  assert.ok(existsSync(join(home, 'mods', 'agentes-claude', 'main.js')))
  assert.deepEqual(json(join(home, 'shared.json')), { 'frame.welcomed': 'finished' })
  assert.deepEqual(json(join(home, 'settings.json')), { sounds: { enabled: false } })
  const [block] = json(join(home, 'layouts', 'agentes.json')).children
  assert.deepEqual(block.content, { mod: 'agentes-claude', props: { granja: true } })
  assert.deepEqual(log().filter(line => line.startsWith('open ')), [`open -n -a Herdr --env HERDR_APP_HOME=${home}`])
  assert.equal(log().at(-1), switchCall(home))
})

test('with the window already open it only switches the layout', t => {
  const { root, home, run, log } = sandbox(t)
  writeFileSync(join(root, 'up'), '')

  assert.equal(run().status, 0)

  assert.deepEqual(log(), [`herdr-app[${home}] status`, switchCall(home)])
})

test('a window that takes a while to start gets the layout once it answers', t => {
  const { root, home, run, log } = sandbox(t)
  writeFileSync(join(root, 'pending'), '3')

  assert.equal(run().status, 0)

  // The check before opening, two failures while waiting and the answer.
  assert.equal(log().filter(line => line.endsWith(' status')).length, 5)
  assert.equal(log().at(-1), switchCall(home))
})

test('running again keeps the settings the user changed', t => {
  const { home, run } = sandbox(t)
  run()
  writeFileSync(join(home, 'shared.json'), '{"propio":1}')
  writeFileSync(join(home, 'settings.json'), '{"sounds":{"enabled":true}}')

  assert.equal(run().status, 0)

  assert.deepEqual(json(join(home, 'shared.json')), { propio: 1 })
  assert.deepEqual(json(join(home, 'settings.json')), { sounds: { enabled: true } })
})

test('the Herdr it is launched from is neither installed into nor addressed', t => {
  const { root, home, run, log } = sandbox(t)
  const current = join(root, 'current herdr')
  mkdirSync(current)

  assert.equal(run({ HERDR_APP_HOME: current }).status, 0)

  assert.deepEqual(readdirSync(current), [])
  assert.equal(readFileSync(join(root, 'installed'), 'utf8'), `${home}\n`)
  for (const line of log().filter(one => one.startsWith('herdr-app'))) assert.ok(line.startsWith(`herdr-app[${home}]`), line)
})

test('without HERDR_AGENTES_HOME the folder is ~/.config/herdr-agentes', t => {
  const { env, run } = sandbox(t)

  assert.equal(run({ HERDR_AGENTES_HOME: '' }).status, 0)

  assert.ok(existsSync(join(env.HOME, '.config', 'herdr-agentes', 'layouts', 'agentes.json')))
})

test('a failed install stops before opening any window', t => {
  const { root, run, log } = sandbox(t)
  writeFileSync(join(root, 'install-fails'), '')

  assert.notEqual(run().status, 0)

  assert.deepEqual(log(), [])
})

test('a window that never starts ends in an error', t => {
  const { root, run } = sandbox(t)
  writeFileSync(join(root, 'never-starts'), '')

  assert.notEqual(run().status, 0)
})
