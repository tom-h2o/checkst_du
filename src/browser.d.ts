// Browser-Funktionen, die noch nicht zum Standard gehoeren und deshalb in den
// mitgelieferten Typen fehlen.

/** Chrome auf Android: Die App laesst sich installieren. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<unknown>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface WindowEventMap {
  beforeinstallprompt: BeforeInstallPromptEvent
}

interface Navigator {
  /** Safari auf dem iPhone: Die App laeuft vom Homescreen. */
  readonly standalone?: boolean
}
