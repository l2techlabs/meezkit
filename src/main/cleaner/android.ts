// Android SDK system images no emulator uses, emulator snapshots, and Gradle
// distributions downloaded by project wrappers.
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { HOME, dirSize } from '../platform'
import { LOCAL, compareVersions, envDir, folderEntry, isRealDir, pick, subdirs, type Scanner } from './common'

export const SDK = envDir('ANDROID_HOME', envDir('ANDROID_SDK_ROOT', pick(join(HOME, 'Library', 'Android', 'sdk'), join(HOME, 'Android', 'Sdk'), join(LOCAL, 'Android', 'Sdk'))))
const AVD_HOME = envDir('ANDROID_AVD_HOME', join(envDir('ANDROID_USER_HOME', join(HOME, '.android')), 'avd'))
const GRADLE_DISTS = join(envDir('GRADLE_USER_HOME', join(HOME, '.gradle')), 'wrapper', 'dists')

/** "system-images/android-34/google_apis/arm64-v8a" from an AVD's config.ini, normalised. */
export function imageOf(configIni: string): string | null {
  const m = /^image\.sysdir\.1\s*=\s*(.+)$/m.exec(configIni)
  return m ? m[1].trim().replace(/\\/g, '/').replace(/\/+$/, '') : null
}

/** "gradle-8.10.2-bin" → "8.10.2" */
export const gradleVersion = (dir: string): string => basename(dir).replace(/^gradle-/, '').replace(/-(bin|all)$/, '')

export const scanAndroid: Scanner = async (ctx) => {
  const avds = (await subdirs(AVD_HOME)).filter((d) => d.endsWith('.avd'))
  const used = new Set<string>()
  for (const avd of avds) {
    const image = imageOf(await readFile(join(avd, 'config.ini'), 'utf8').catch(() => ''))
    if (image) used.add(image)
  }

  // System images no emulator uses
  for (const api of await subdirs(join(SDK, 'system-images'))) {
    for (const tag of await subdirs(api)) {
      for (const abi of await subdirs(tag)) {
        if (ctx.cancelled) return
        const rel = ['system-images', basename(api), basename(tag), basename(abi)].join('/')
        if (used.has(rel)) continue
        ctx.progress(abi)
        ctx.add(
          folderEntry('android', abi, await dirSize(abi), {
            name: `${basename(api)} · ${basename(tag)}`,
            badge: basename(abi),
            icon: 'android',
            detail: 'System image no emulator uses. Download it again from Android Studio’s SDK Manager if needed.',
            recommended: true
          })
        )
      }
    }
  }

  // Emulator snapshots
  for (const avd of avds) {
    const snaps = join(avd, 'snapshots')
    if (ctx.cancelled || !(await isRealDir(snaps))) continue
    ctx.progress(snaps)
    ctx.add(
      folderEntry('android', snaps, await dirSize(snaps), {
        name: `${basename(avd, '.avd').replace(/_/g, ' ')} snapshots`,
        badge: 'emulator',
        icon: 'android',
        detail: 'Saved emulator states. The emulator cold-boots next time.',
        recommended: true
      })
    )
  }

  // Gradle distributions; the newest one stays unselected
  const dists = (await subdirs(GRADLE_DISTS)).filter((d) => basename(d).startsWith('gradle-'))
  const newest = dists.map(gradleVersion).sort((a, b) => compareVersions(b, a))[0]
  for (const dist of dists) {
    if (ctx.cancelled) return
    ctx.progress(dist)
    const version = gradleVersion(dist)
    ctx.add(
      folderEntry('android', dist, await dirSize(dist), {
        name: `Gradle ${version}`,
        badge: 'wrapper',
        icon: 'gradle',
        detail:
          version === newest
            ? 'Newest Gradle your projects downloaded. ./gradlew downloads it again if needed.'
            : 'Older Gradle a project wrapper downloaded. ./gradlew downloads it again if a project still uses it.',
        recommended: version !== newest
      })
    )
  }
  if (!(await isRealDir(SDK)) && !dists.length) return 'No Android SDK or Gradle downloads found.'
}
