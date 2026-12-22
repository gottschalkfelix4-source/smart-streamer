import sharp from 'sharp'
for (const n of [180, 192, 512]) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 56 56"><rect width="56" height="56" fill="#e95121"/><path transform="translate(8 8)" fill="none" stroke="#fff9ed" stroke-width="4.6" stroke-linecap="round" d="M4 17v6m8-13v20m8-26v32m8-24v16m8-12v8"/></svg>'
  await sharp(Buffer.from(svg))
    .resize(n)
    .png()
    .toFile('public/icon-' + n + '.png')
}
