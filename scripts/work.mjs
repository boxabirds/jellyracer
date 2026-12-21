import { mkdirSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Keep staging trees and long-running browser profiles on the project volume.
// Callers remove their own unique directory in a finally block.
export function workDir(prefix) {
  const root = resolve(import.meta.dirname, '../.work')
  mkdirSync(root, { recursive: true, mode: 0o700 })
  return mkdtempSync(join(root, prefix))
}
