// Runtimes installed outside mise (Homebrew, pyenv, nvm, SDKMAN!, …), as Dev Cleaner items.
import { removeLegacy, scanLegacy } from '../legacy/scan'
import { itemId, type Scanner } from './common'

export const scanLegacyRuntimes: Scanner = async (ctx) => {
  ctx.progress('Homebrew, Scoop, pyenv, rbenv, nvm, fnm, Volta, FVM, SDKMAN!, asdf…')
  for (const it of await scanLegacy()) {
    if (ctx.cancelled) return
    ctx.add({
      item: {
        id: itemId('legacy', it.path),
        category: 'legacy',
        name: `${it.tool} ${it.version}`,
        badge: it.source,
        icon: it.tool,
        path: it.path,
        sizeBytes: it.sizeBytes,
        needsAdmin: it.needsAdmin,
        recommended: false,
        detail:
          it.kind === 'homebrew' || it.kind === 'homebrew-cask'
            ? 'Removed with brew uninstall, so Homebrew stays consistent.'
            : it.kind === 'scoop'
              ? 'Removed with scoop uninstall, so Scoop stays consistent.'
              : `Installed by ${it.source}. Keep it by linking it into mise on the Runtimes page.`,
        warning: it.linkedInMise ? 'mise has a version linked to this folder; removing it breaks that link.' : undefined
      },
      clean: async (sender) => {
        await removeLegacy(it.id, sender)
        return it.sizeBytes
      }
    })
  }
}
