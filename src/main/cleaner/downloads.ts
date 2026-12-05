// Big downloads developers forget about: AI models (Hugging Face, Ollama,
// LM Studio) and browsers fetched by test tools (Playwright, Puppeteer, Cypress).
import { basename, join } from 'node:path'
import { HOME, dirSize } from '../platform'
import { LOCAL, XDG_CACHE, envDir, folderEntry, isRealDir, pick, subdirs, type Scanner } from './common'

/** "models--meta-llama--Llama-3.1-8B" → "meta-llama/Llama-3.1-8B" */
export function hfName(dir: string): string {
  return basename(dir).replace(/^(models|datasets|spaces)--/, '').split('--').join('/')
}

export const scanDownloads: Scanner = async (ctx) => {
  const folder = async (path: string, fields: Parameters<typeof folderEntry>[3]): Promise<void> => {
    if (ctx.cancelled || !(await isRealDir(path))) return
    ctx.progress(path)
    ctx.add(folderEntry('downloads', path, await dirSize(path), fields))
  }

  // Hugging Face: one item per downloaded model or dataset.
  const hfHub = envDir('HF_HUB_CACHE', join(envDir('HF_HOME', join(HOME, '.cache', 'huggingface')), 'hub'))
  for (const dir of await subdirs(hfHub)) {
    if (!/^(models|datasets)--/.test(basename(dir))) continue
    await folder(dir, {
      name: hfName(dir),
      badge: basename(dir).startsWith('datasets--') ? 'dataset' : 'model',
      icon: 'huggingface',
      detail: 'Hugging Face download. Fetched again the next time a script loads it.',
      warning: 'Large models can take a long time to download again.',
      recommended: false
    })
  }

  await folder(envDir('OLLAMA_MODELS', join(HOME, '.ollama', 'models')), {
    name: 'Ollama models',
    icon: 'ollama',
    detail: 'Every model you pulled. Quit Ollama first; get one back with ollama pull.',
    warning: 'Removes all local Ollama models.',
    recommended: false
  })
  for (const p of [join(HOME, '.lmstudio', 'models'), join(HOME, '.cache', 'lm-studio', 'models')]) {
    await folder(p, {
      name: 'LM Studio models',
      icon: 'lmstudio',
      detail: 'Models downloaded in LM Studio. Download them again from its Discover tab.',
      warning: 'Removes all local LM Studio models.',
      recommended: false
    })
  }

  await folder(envDir('PLAYWRIGHT_BROWSERS_PATH', pick(join(HOME, 'Library', 'Caches', 'ms-playwright'), join(XDG_CACHE, 'ms-playwright'), join(LOCAL, 'ms-playwright'))), {
    name: 'Playwright browsers',
    icon: 'playwright',
    detail: 'Browsers downloaded for Playwright tests. npx playwright install gets them back.',
    recommended: true
  })
  await folder(envDir('PUPPETEER_CACHE_DIR', join(HOME, '.cache', 'puppeteer')), {
    name: 'Puppeteer browsers',
    icon: 'puppeteer',
    detail: 'Chrome builds downloaded by Puppeteer. Fetched again on the next npm install.',
    recommended: true
  })
  await folder(envDir('CYPRESS_CACHE_FOLDER', pick(join(HOME, 'Library', 'Caches', 'Cypress'), join(XDG_CACHE, 'Cypress'), join(LOCAL, 'Cypress', 'Cache'))), {
    name: 'Cypress app',
    icon: 'cypress',
    detail: 'Cypress binaries for every version you installed. npx cypress install gets one back.',
    recommended: true
  })
}
