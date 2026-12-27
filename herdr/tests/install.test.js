import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../install.sh', import.meta.url))
const LONG_AGO = new Date('2000-01-01')

const install = home => execFileSync('bash', [SCRIPT], { env: { ...process.env, HERDR_APP_HOME: home }, stdio: 'ignore' })

const filesOf = folder => readdirSync(folder, { recursive: true })
  .map(name => join(folder, name))
  .filter(path => statSync(path).isFile())

// Herdr reloads the mod on every file written, so installing again must write only what changed.
test('installing again writes only the files that changed', () => {
  const home = mkdtempSync(join(tmpdir(), 'herdr-install-'))
  install(home)
  const mod = join(home, 'mods', 'agentes-claude')
  const files = filesOf(mod)
  const changed = join(mod, 'animales3d', 'dog.png')
  appendFileSync(changed, 'x')
  for (const file of files) utimesSync(file, LONG_AGO, LONG_AGO)

  install(home)

  const written = files.filter(file => statSync(file).mtime > LONG_AGO)
  assert.deepEqual(written, [changed])
  const source = fileURLToPath(new URL('../agentes-claude/animales3d/dog.png', import.meta.url))
  assert.deepEqual(readFileSync(changed), readFileSync(source))
})

// A `cp` ahead in the PATH that copies once and then fails: an install cut half way.
const cutAfterOneCopy = () => {
  const bin = mkdtempSync(join(tmpdir(), 'herdr-cp-'))
  writeFileSync(join(bin, 'cp'), `#!/bin/sh
[ -e "${bin}/used" ] && exit 1
: > "${bin}/used"
exec /bin/cp "$@"
`, { mode: 0o755 })

  return `${bin}:${process.env.PATH}`
}

test('a first install cut half way can be run again', () => {
  const home = mkdtempSync(join(tmpdir(), 'herdr-install-'))
  assert.throws(() => execFileSync('bash', [SCRIPT], {
    env: { ...process.env, HERDR_APP_HOME: home, PATH: cutAfterOneCopy() }, stdio: 'ignore',
  }))

  install(home)

  assert.ok(statSync(join(home, 'mods', 'agentes-claude', 'main.js')).isFile())
})

test('a folder of someone else without mod.json is left untouched', () => {
  const home = mkdtempSync(join(tmpdir(), 'herdr-install-'))
  const mod = join(home, 'mods', 'agentes-claude')
  mkdirSync(mod, { recursive: true })
  writeFileSync(join(mod, 'main.js'), 'ajeno')

  assert.throws(() => install(home))

  assert.deepEqual(readdirSync(mod), ['main.js'])
  assert.equal(readFileSync(join(mod, 'main.js'), 'utf8'), 'ajeno')
})

test('a mod of someone else with the same folder name is left untouched', t => {
  const home = mkdtempSync(join(tmpdir(), 'herdr-install-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const mod = join(home, 'mods', 'agentes-claude')
  mkdirSync(mod, { recursive: true })
  writeFileSync(join(mod, 'mod.json'), '{"title":"Agentes de otro"}')

  assert.throws(() => install(home))

  assert.deepEqual(readdirSync(mod), ['mod.json'])
  assert.equal(readFileSync(join(mod, 'mod.json'), 'utf8'), '{"title":"Agentes de otro"}')
})

test('every module the installed mod imports is installed with it', t => {
  const home = mkdtempSync(join(tmpdir(), 'herdr-install-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  install(home)
  const mod = join(home, 'mods', 'agentes-claude')

  const imported = filesOf(mod)
    .filter(path => path.endsWith('.js'))
    .flatMap(path => [...readFileSync(path, 'utf8').matchAll(/(?:from|import)\s+["']\.\/([^"']+)["']/g)])
    .map(match => match[1])

  assert.ok(imported.length > 0)
  for (const name of imported) assert.ok(statSync(join(mod, name)).isFile(), name)
})
