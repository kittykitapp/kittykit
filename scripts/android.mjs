import { cp, rm } from 'node:fs/promises'
import { ensureDownloader } from './ytdlp.mjs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import path from 'node:path'

const generated = 'android/app/build/generated/riff'
const raw = generated + '/res/raw'
const file = raw + '/ytdlp'
await ensureDownloader(file)
await rm(generated + '/assets', { recursive: true, force: true })
// WebView calls the native encoder. Leave the large browser-only worker and WASM out.
await cp('dist', generated + '/assets', {
  recursive: true,
  filter: file => !/^(?:ffmpeg-core-|worker-|media-|sw\.js|.*\.apk$)/.test(path.basename(file)),
})
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(homedir(), 'Library/Android/sdk')
execFileSync(process.platform === 'win32' ? 'gradlew.bat' : './gradlew', [':app:assembleDebug'], {
  stdio: 'inherit', cwd: 'android', env: { ...process.env, ANDROID_HOME: sdk },
})
await cp('android/app/build/outputs/apk/debug/app-debug.apk', 'public/Riff.apk')
await cp('public/Riff.apk', 'dist/Riff.apk')
console.log('Built dist/Riff.apk')
