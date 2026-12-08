/** Images attached to an answer or a follow-up are stored with it and reach the thread in the same message. */
import { expect, it, vi } from 'vitest'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment/types'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { renderItem } from '../../src/host/render.ts'
import { deliveryFixture, thread, TIME_ZONE } from './delivery.fixture.ts'

const blocks = (content: readonly ContentBlock[]) => content.map(block => block.type === 'image'
  ? { type: 'image', attachmentId: block.attachment.attachmentId }
  : block)

it('stores the images of a typed answer and sends them after the words in one message', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const [red, blue] = [f.images.add('red', 'red.png'), f.images.add('blue')]
  const result = await f.service.answer({ itemId: item.id, revision: 1, text: ' Like these ', images: [red, blue], from: 'view' })
  expect(result.outcome).toBe('recorded')
  await f.settle()
  const answer = f.decision(item).answers[0]!
  expect(answer).toMatchObject({ words: 'Like these', images: [red, blue], options: [], delivery: { stage: 'read' } })
  expect(blocks(f.logged()[0]!.content)).toEqual([
    { type: 'text', text: 'D1: "Like these"' },
    { type: 'image', attachmentId: red.attachmentId },
    { type: 'image', attachmentId: blue.attachmentId },
  ])
  const text = renderItem(f.decision(item), f.store.threadOrDefault(thread), TIME_ZONE)
  expect(text).toContain('"Like these" [2 images attached], given in the Decisions view')
})

it('stores the images of a follow-up whose words are empty and sends them with the follow-up line', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const family = await f.store.askQuestion(thread, { question: 'Which banner?', askedIn: 'chat' })
  const red = f.images.add('red')
  expect(await f.service.followUp({ itemId: item.id, text: '  ', images: [red], from: 'view' })).toMatchObject({ outcome: 'recorded', label: 'D1.1' })
  expect(await f.service.followUp({ itemId: family.id, text: 'And this?', images: [red], from: 'page' })).toMatchObject({ outcome: 'recorded', label: 'Q1.1' })
  await f.settle()
  expect(f.decision(item).followUps[0]).toMatchObject({ question: '', images: [red], delivery: { stage: 'read' } })
  expect(f.logged().map(message => blocks(message.content))).toEqual([
    [{ type: 'text', text: 'D1 follow-up: ""' }, { type: 'image', attachmentId: red.attachmentId }],
    [{ type: 'text', text: 'Q1 follow-up: "And this?"' }, { type: 'image', attachmentId: red.attachmentId }],
  ])
  const text = renderItem(f.decision(item), f.store.threadOrDefault(thread), TIME_ZONE)
  expect(text).toMatch(/D1\.1 \([^)]*\)\.  \[1 image attached\]/u)
})

it('refuses images the message could not carry before anything is recorded', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const images = ['a', 'b', 'c', 'd'].map(seed => f.images.add(seed))
  const big = { ...f.images.add('big'), bytes: 90 }
  const missing = { ...images[0]!, attachmentId: images[0]!.attachmentId.replace(/.$/u, '0') as ImageAttachmentRef['attachmentId'] }
  const bad = { code: 'gateway/bad-request' }
  await expect(f.service.answer({ itemId: item.id, revision: 1, text: 'x', images, from: 'view' }))
    .rejects.toMatchObject({ ...bad, message: 'Attach at most 3 images.' })
  await expect(f.service.answer({ itemId: item.id, revision: 1, text: 'x', images: [big, big], from: 'view' }))
    .rejects.toMatchObject({ ...bad, message: 'The images are too large to send together.' })
  await expect(f.service.followUp({ itemId: item.id, text: 'x', images: [missing], from: 'view' }))
    .rejects.toMatchObject({ ...bad, message: expect.stringMatching(/^An attached image could not be read: Error: no image /u) })
  await expect(f.service.answer({ itemId: item.id, revision: 1, option: 'A', images: [images[0]!], from: 'view' }))
    .rejects.toMatchObject({ ...bad, message: 'Give either option or text, and not an empty text; images go with text only.' })
  await expect(f.service.followUp({ itemId: item.id, text: ' ', images: [], from: 'view' }))
    .rejects.toMatchObject({ ...bad, message: 'The question is empty.' })
  expect(f.decision(item)).toMatchObject({ answers: [], followUps: [] })
})

it('refuses images when the thread reads text only, and sends a note instead when the model changed after recording', async () => {
  const f = await deliveryFixture()
  const [first, second] = [await f.raise(), await f.raise()]
  const red = f.images.add('red')
  f.model.textOnly = true
  await expect(f.service.answer({ itemId: first.id, revision: 1, text: 'Like this', images: [red], from: 'view' }))
    .rejects.toMatchObject({ code: 'decisions/images-unreadable', details: { model: 'mock' } })
  expect(f.decision(first).answers).toEqual([])
  f.model.textOnly = false
  const delivery = Reflect.get(f.service, 'delivery') as object
  const textOnly = vi.spyOn(delivery as { textOnlyModel: () => Promise<string | undefined> }, 'textOnlyModel')
  textOnly.mockResolvedValueOnce(undefined).mockResolvedValueOnce('mock')
  await f.service.followUp({ itemId: second.id, text: 'Like this?', images: [red, red], from: 'view' })
  await f.settle()
  expect(f.decision(second).followUps[0]).toMatchObject({ images: [red, red], delivery: { stage: 'read' } })
  expect(f.logged()[0]!.content).toEqual([
    { type: 'text', text: 'D2 follow-up: "Like this?"\n\n(The user attached 2 images, which this model cannot read.)' },
  ])
  textOnly.mockResolvedValueOnce(undefined).mockResolvedValueOnce('mock')
  await f.service.answer({ itemId: second.id, revision: 1, text: 'This one', images: [red], from: 'view' })
  await f.settle()
  expect(f.logged()[1]!.content).toEqual([
    { type: 'text', text: 'D2: "This one"\n\n(The user attached an image, which this model cannot read.)' },
  ])
})
