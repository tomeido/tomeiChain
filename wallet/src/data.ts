import { ed25519 } from '@noble/curves/ed25519.js'
import { blake3 } from '@noble/hashes/blake3.js'
import { bytesToHex, concatBytes, hexToBytes } from '@noble/hashes/utils.js'

export { bytesToHex as hex, concatBytes as concat, hexToBytes as unhex }
export type JsonObject = Record<string, unknown>

export class UserError extends Error {}

export function check(ok: unknown, message = '데이터 형식이 올바르지 않습니다.'): asserts ok {
  if (!ok) throw new UserError(message)
}

export function object(value: unknown): JsonObject {
  check(value !== null && typeof value === 'object' && !Array.isArray(value))
  return value as JsonObject
}

export function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw new UserError('JSON 파일이나 응답을 읽지 못했습니다.')
  }
}

export function uint(value: unknown): number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
  return value
}

export function hash(value: unknown, bytes = 32): string {
  check(typeof value === 'string' && value.length === bytes * 2 && /^[a-f0-9]+$/.test(value),
    '해시나 서명 형식이 올바르지 않습니다.')
  return value
}

export function utf8(text: string) {
  return new TextEncoder().encode(text)
}

export function digest(...parts: Uint8Array[]): string {
  const state = blake3.create()
  for (const part of parts) state.update(part)
  return bytesToHex(state.digest())
}

export function random(size: number) {
  return crypto.getRandomValues(new Uint8Array(size))
}

export function validKey(key: Uint8Array): boolean {
  try {
    const point = ed25519.Point.fromBytes(key, false)
    return !point.isSmallOrder() && point.isTorsionFree()
  } catch {
    return false
  }
}

export function verify(key: Uint8Array, signature: string, message: Uint8Array): void {
  check(validKey(key) && ed25519.verify(hexToBytes(hash(signature, 64)), message, key, { zip215: false }),
    '서명이 올바르지 않습니다. 출처와 내용을 확인하세요.')
}
