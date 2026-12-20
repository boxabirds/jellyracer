import test from 'node:test'
import assert from 'node:assert/strict'
import { Rotation } from '../src/audio/rotation.ts'
import { random } from '../src/game/math.ts'

test('Jelly FM plays every song once per rotation and never repeats across the boundary', () => {
  const songs = ['A.mp3', 'B.m4a', 'C.mp3', 'D.m4a', 'E.mp3', 'F.mp3']
  const playlist = new Rotation(songs, random(231))
  let previous
  const starts = new Set()
  for (let n = 0; n < 100; n++) {
    const batch = []
    starts.add(playlist.peek())
    for (let i = 0; i < songs.length; i++) {
      const next = playlist.peek()
      assert.equal(playlist.peek(), next)
      assert.equal(playlist.next(), next)
      assert.notEqual(previous, next)
      previous = next
      batch.push(next)
    }
    assert.deepEqual(batch.sort(), songs)
  }
  assert.equal(starts.size, songs.length)
})

test('Removing all or all but one of the music files does not block the game', () => {
  const none = new Rotation([])
  assert.equal(none.next(), undefined)
  const solo = new Rotation(['solo.m4a'])
  assert.equal(solo.next(), 'solo.m4a')
  assert.equal(solo.next(), 'solo.m4a')
})
