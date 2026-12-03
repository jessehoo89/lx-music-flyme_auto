import { NativeEventEmitter, NativeModules } from 'react-native'

export interface LocalImportStartResult {
  port: number
  ip: string | null
  url: string
}

export interface LocalImportEvent {
  type: 'url' | 'script'
  value: string
  name?: string
}

interface LocalImportServerModuleType {
  start: (port: number, token: string) => Promise<LocalImportStartResult>
  stop: () => Promise<void>
  generateQr: (text: string, size: number) => Promise<string>
  addListener: (eventName: string) => void
  removeListeners: (count: number) => void
}

const LocalImportServer = NativeModules.LocalImportServer as LocalImportServerModuleType

export const startLocalImportServer = (port: number, token: string): Promise<LocalImportStartResult> => LocalImportServer.start(port, token)

export const stopLocalImportServer = (): Promise<void> => LocalImportServer.stop()

export const generateQrCode = (text: string, size: number): Promise<string> => LocalImportServer.generateQr(text, size)

export const onLocalImportEvent = (handler: (event: LocalImportEvent) => void) => {
  const emitter = new NativeEventEmitter(LocalImportServer as any)
  return emitter.addListener('localImportScript', handler)
}
