import type { MeezKitApi } from '../shared/types'

declare global {
  interface Window {
    meezkit: MeezKitApi
  }
}

export {}
