import { describe, expect, it } from 'vitest'
import { APP_VERSION } from './version'
import pkgRaw from '../../package.json?raw'

describe('APP_VERSION', () => {
  it('é a versão do package.json (o rodapé de Ajustes mostra esta)', () => {
    expect(APP_VERSION).toBe((JSON.parse(pkgRaw) as { version: string }).version)
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
  })
})
