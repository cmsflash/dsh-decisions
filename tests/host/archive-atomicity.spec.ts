/** Archive deletion compensation and conflict-checked restart recovery. */
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, it } from 'vitest'
import { migrateArchive } from '../../src/host/archive.ts'
import { content, one, openStore } from './store.fixture.ts'

it('undoes the archive write when deleting the live record fails', async () => {
  const { store, domain } = await openStore()
  const item = await store.raiseDecision(one, content(), {})
  const originalDelete = domain.table('items').delete.bind(domain.table('items'))
  domain.table('items').delete = id => id === item.id ? Promise.reject(new Error('EIO: live delete failed')) : originalDelete(id)
  await expect(store.archive(item.id)).rejects.toThrow('EIO: live delete failed')
  expect(store.item(item.id)).toMatchObject({ kind: 'decision', state: 'open' })
  expect(store.archivedItem(item.id)).toBeUndefined()
  domain.table('items').delete = originalDelete
})

it('pins an item archive-only when both the live delete and its rollback fail', async () => {
  const fixture = await openStore()
  const { store, domain } = fixture
  const item = await store.raiseDecision(one, content(), {})
  domain.table('items').delete = () => Promise.reject(new Error('EIO: live delete failed'))
  domain.table('archive').delete = () => Promise.reject(new Error('EIO: archive rollback failed'))
  let noticed = false
  const unsubscribe = store.onChange(change => {
    if ('archivedItem' in change && change.archivedItem.id === item.id) noticed = true
  })
  await expect(store.archive(item.id)).rejects.toMatchObject({ code: 'DECISIONS_ARCHIVE_FAILED' })
  unsubscribe()
  expect(noticed).toBe(true)
  expect(store.item(item.id)).toBeUndefined()
  expect(store.archivedItem(item.id)).toMatchObject({ archivedReason: 'user' })
  expect(store.readableItem(item.id)).toMatchObject({ archivedReason: 'user' })
  await expect(store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view' }))
    .rejects.toMatchObject({ code: 'DECISIONS_ARCHIVE_FAILED' })
  await expect(store.restore(item.id, 'user')).rejects.toMatchObject({
    code: 'DECISIONS_ARCHIVE_FAILED',
    message: 'D1: the archive change and its rollback both failed after a storage error. Restart the Host to reconcile this record before changing it again.',
  })
  const reopened = await fixture.reopen()
  expect(reopened.store.item(item.id)).toBeUndefined()
  expect(reopened.store.archivedItem(item.id)).toMatchObject({ archivedReason: 'user' })
})

it('removes a restored live copy when its archive delete fails', async () => {
  const { store, domain } = await openStore()
  const item = await store.raiseDecision(one, content(), {})
  await store.archive(item.id)
  domain.table('archive').delete = () => Promise.reject(new Error('EIO: archive delete failed'))
  await expect(store.restore(item.id, 'user')).rejects.toThrow('EIO: archive delete failed')
  expect(store.item(item.id)).toBeUndefined()
  expect(store.archivedItem(item.id)).toMatchObject({ archivedReason: 'user' })
})

it('restores an older live copy when archive deletion fails during restore', async () => {
  const { store, domain, clock } = await openStore()
  const item = await store.raiseDecision(one, content(), {})
  await store.archive(item.id)
  const previousLive = { ...item, title: 'Interrupted older live copy', updatedAt: clock.advance(60_000) }
  await domain.table('items').put(item.id, previousLive)
  domain.table('archive').delete = () => Promise.reject(new Error('EIO: archive delete failed'))
  await expect(store.restore(item.id, 'user')).rejects.toThrow('EIO: archive delete failed')
  expect(store.item(item.id)).toMatchObject({ title: previousLive.title })
  expect(store.archivedItem(item.id)).toMatchObject({ archivedReason: 'user' })
})

it('pins a record archive-only when restore compensation also fails', async () => {
  const { store, domain } = await openStore()
  const item = await store.raiseDecision(one, content(), {})
  await store.archive(item.id)
  domain.table('items').delete = () => Promise.reject(new Error('EIO: live rollback failed'))
  domain.table('archive').delete = () => Promise.reject(new Error('EIO: archive delete failed'))
  let noticed = false
  const unsubscribe = store.onChange(change => {
    if ('archivedItem' in change && change.archivedItem.id === item.id) noticed = true
  })
  await expect(store.restore(item.id, 'user')).rejects.toMatchObject({ code: 'DECISIONS_ARCHIVE_FAILED' })
  unsubscribe()
  expect(noticed).toBe(true)
  expect(store.item(item.id)).toBeUndefined()
  expect(store.archivedItem(item.id)).toMatchObject({ archivedReason: 'user' })
  await expect(store.restore(item.id, 'user')).rejects.toMatchObject({
    code: 'DECISIONS_ARCHIVE_FAILED',
    message: expect.stringContaining('both failed after a storage error'),
  })
})

it('backs up the older version of each conflicting duplicate and keeps the later modification', async () => {
  const messages: string[] = []
  const { store, domain, clock, tableDir } = await openStore({ log: message => { messages.push(message) } })
  const first = await store.raiseDecision(one, content(), {})
  await store.archive(first.id)
  const archiveBefore = await readFile(path.join(tableDir('archive'), `${first.id}.json`))
  await domain.table('items').put(first.id, { ...first, title: 'Live edit after archive', updatedAt: clock.advance(60_000) })

  const second = await store.raiseDecision(one, content(), {})
  await store.archive(second.id)
  const staleLive = { ...second, title: 'Stale live copy', updatedAt: second.updatedAt }
  await domain.table('items').put(second.id, staleLive)
  const liveBefore = await readFile(path.join(tableDir('items'), `${second.id}.json`))
  await domain.table('archive').update(second.id, item => ({ ...item, updatedAt: clock.advance(60_000) }))

  await store.migrate()
  expect(store.item(first.id)).toMatchObject({ title: 'Live edit after archive' })
  expect(store.archivedItem(first.id)).toBeUndefined()
  expect(store.archivedItem(second.id)).toMatchObject({ title: second.title, archivedReason: 'user' })
  expect(store.item(second.id)).toBeUndefined()
  const archiveBackups = (await readdir(tableDir('archive'))).filter(name => name.includes('.json.bak.'))
  expect(archiveBackups).toHaveLength(1)
  expect(await readFile(path.join(tableDir('archive'), archiveBackups[0]!))).toEqual(archiveBefore)
  const liveBackups = (await readdir(tableDir('items'))).filter(name => name.includes('.json.bak.'))
  expect(liveBackups).toHaveLength(1)
  expect(await readFile(path.join(tableDir('items'), liveBackups[0]!))).toEqual(liveBefore)
  expect(messages).toEqual([
    expect.stringMatching(/kept live record, backed up archive to .*\.json\.bak\.\d{12}$/u),
    expect.stringMatching(/kept archive record, backed up items to .*\.json\.bak\.\d{12}$/u),
  ])
  expect(staleLive.title).toBe('Stale live copy')

  const third = await store.raiseDecision(one, content(), {})
  await store.archive(third.id)
  await store.migrate()
  expect(store.item(third.id)).toBeUndefined()
  expect(messages).toHaveLength(2)
})

it('refuses to discard a conflict when logging or backup support is unavailable', async () => {
  const fixture = await openStore()
  const { store, domain } = fixture
  const item = await store.raiseDecision(one, content(), {})
  await store.archive(item.id)
  await domain.table('items').put(item.id, { ...item, title: 'Changed after archive', updatedAt: fixture.clock.advance(60_000) })
  Reflect.set(domain, 'unit', {})
  await expect(migrateArchive(domain, fixture.clock.now)).rejects.toThrow('no conflict logger')
  await expect(migrateArchive(domain, fixture.clock.now, () => {})).rejects.toThrow('internal backup capability is unavailable')
  Reflect.set(fixture.store, 'options', { ...Reflect.get(store, 'options'), log: undefined })
  await expect(migrateArchive(domain, fixture.clock.now)).rejects.toThrow('no conflict logger')
})

it('fails closed and leaves both copies when the storage-domain unit capability disappears', async () => {
  const fixture = await openStore()
  const { store, domain, clock } = fixture
  const item = await store.raiseDecision(one, content(), {})
  await store.archive(item.id)
  const changed = { ...item, title: 'Changed after archive', updatedAt: clock.advance(60_000) }
  await domain.table('items').put(item.id, changed)
  const archivedBefore = domain.table('archive').get(item.id)
  Reflect.deleteProperty(domain, 'unit')
  await expect(migrateArchive(domain, clock.now, () => {})).rejects.toMatchObject({
    code: 'DECISIONS_ARCHIVE_FAILED', message: expect.stringContaining('Domain has no public backupRecord'),
  })
  expect(domain.table('items').get(item.id)).toEqual(changed)
  expect(domain.table('archive').get(item.id)).toEqual(archivedBefore)
  Reflect.set(domain, 'unit', null)
  await expect(migrateArchive(domain, clock.now, () => {})).rejects.toMatchObject({ code: 'DECISIONS_ARCHIVE_FAILED' })
})
