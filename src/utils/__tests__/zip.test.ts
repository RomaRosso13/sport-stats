import { describe, expect, it } from 'vitest'

import { buildZip, crc32, slugifyFileName } from '../zip'

const enc = new TextEncoder()

// Lector mínimo: recorre el directorio central como lo haría unzip.
function readZip(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const endAt = bytes.length - 22
  expect(v.getUint32(endAt, true)).toBe(0x06054B50)
  const count = v.getUint16(endAt + 10, true)
  let p = v.getUint32(endAt + 16, true)
  const files: Record<string, string> = {}
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014B50)
    const method = v.getUint16(p + 10, true)
    const crc = v.getUint32(p + 16, true)
    const size = v.getUint32(p + 20, true)
    const nameLen = v.getUint16(p + 28, true)
    const localAt = v.getUint32(p + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen))
    const localNameLen = v.getUint16(localAt + 26, true)
    const data = bytes.subarray(localAt + 30 + localNameLen, localAt + 30 + localNameLen + size)
    expect(method).toBe(0) // store, sin compresión
    const raw = data
    expect(crc32(raw)).toBe(crc)
    files[name] = new TextDecoder().decode(raw)
    p += 46 + nameLen
  }
  return files
}

describe('zip', () => {
  it('crc32 conocido', () => {
    expect(crc32(enc.encode('123456789'))).toBe(0xCBF43926)
    expect(crc32(new Uint8Array())).toBe(0)
  })

  it('arma un zip legible con nombres UTF-8 y repetidos numerados', () => {
    const zip = buildZip([
      { name: 'jornada.png', data: enc.encode('uno') },
      { name: 'partido-ñandús.png', data: enc.encode('dos') },
      { name: 'jornada.png', data: enc.encode('tres') }
    ])
    expect(readZip(zip)).toEqual({ 'jornada.png': 'uno', 'partido-ñandús.png': 'dos', 'jornada-2.png': 'tres' })
  })

  it('zip vacío', () => {
    expect(readZip(buildZip([]))).toEqual({})
  })

  it('slugifyFileName', () => {
    expect(slugifyFileName('Jornada 5 · Varonil')).toBe('jornada-5-varonil')
    expect(slugifyFileName('Águilas vs. Toros!')).toBe('aguilas-vs-toros')
    expect(slugifyFileName('')).toBe('imagen')
  })
})
