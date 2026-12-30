import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { build } from 'vite'

// Use a directory outside the checkout so its node_modules cannot mask missing declarations.
const archives = resolve(process.argv[2])
const cwd = mkdtempSync(join(archives, 'media-consumer-'))
const options = { cwd, stdio: 'inherit' }
writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
const packs = ['core', 'tokens', 'styles', 'modal', 'media'].map(name => join(archives, 'palmui-' + name + '-0.1.0.tgz'))
execFileSync('npm', ['install', '--engine-strict', '--strict-peer-deps', '--ignore-scripts', '--no-fund', '--no-audit', ...packs], options)

const media = JSON.parse(readFileSync(join(cwd, 'node_modules/@palmui/media/package.json'), 'utf8'))
for (const name of ['@videojs/html', '@videojs/vimeo-video', '@videojs/youtube-video']) {
  const installed = JSON.parse(readFileSync(join(cwd, 'node_modules', name, 'package.json'), 'utf8'))
  assert.equal(installed.version, media.optionalDependencies[name])
}

const entry = `
import { mountImageColorReveal } from '@palmui/media'
import { mountVideoPlayer } from '@palmui/media/player'
import { mountVideoPlaylist } from '@palmui/media/playlist'
import { mountVideoCard } from '@palmui/media/card'
import { mountVideoEmbed } from '@palmui/media/embed'
import { mountNativeVideoPlayer } from '@palmui/media/native'
import { mountPalmAudioPlayer } from '@palmui/media/audio'
const bindings = [mountImageColorReveal, mountVideoPlayer, mountVideoPlaylist, mountVideoCard,
  mountVideoEmbed, mountNativeVideoPlayer, mountPalmAudioPlayer]
if (!bindings.every(binding => typeof binding === 'function')) throw new Error('Missing media export')
`
writeFileSync(join(cwd, 'index.ts'), entry)
writeFileSync(join(cwd, 'index.html'), '<script type="module" src="./index.ts"></script>')
execFileSync(process.execPath, ['--input-type=module', '--eval', entry], options)
execFileSync(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
  '--module', 'nodenext', '--target', 'es2022', 'index.ts'], options)
await build({ root: cwd, configFile: false })
