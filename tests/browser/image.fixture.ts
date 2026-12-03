import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(body) >>> 0)
  return Buffer.concat([length, body, checksum])
}

/** Create a real opaque PNG that is wider than a 390 px item, in this fixture's own workspace. */
export async function writeFixtureImage(home: string): Promise<string> {
  const width = 512
  const height = 64
  const data = Buffer.alloc((1 + width * 4) * height)
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const offset = Math.floor(pixel / width) * (1 + width * 4) + pixel % width * 4 + 1
    data.set([24, 64, 159, 255], offset)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 6, 0, 0, 0], 8)
  const png = Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflateSync(data)), chunk('IEND', Buffer.alloc(0))])
  const output = path.join(home, 'workspace', 'fixture-diagram.png')
  await mkdir(path.dirname(output), { recursive: true })
  await writeFile(output, png)
  return output
}
