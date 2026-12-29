/** Compare rendered pixels at identical coordinates, including image and forced-color compositing. */
export async function capture(page, element, padding = 0) {
  const box = await element.boundingBox()
  const clip = {
    x: box.x - padding, y: box.y - padding,
    width: box.width + 2 * padding, height: box.height + 2 * padding,
  }
  return (await page.screenshot({ clip, scale: 'css', animations: 'disabled' })).toString('base64')
}

export async function contrastingPixels(page, before, after, threshold) {
  return page.evaluate(async ({ before, after, threshold }) => {
    async function read(data) {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, canvas.width, canvas.height)
    }
    const [a, b] = await Promise.all([read(before), read(after)])
    if (a.width !== b.width || a.height !== b.height) throw new Error('Unstable paint bounds')
    const linear = Array.from({ length: 256 }, (_, i) => {
      const c = i / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    const luminance = (p, i) => 0.2126 * linear[p[i]] + 0.7152 * linear[p[i + 1]] + 0.0722 * linear[p[i + 2]] + 0.05
    let count = 0
    for (let i = 0; i < a.data.length; i += 4) {
      const first = luminance(a.data, i)
      const second = luminance(b.data, i)
      if (Math.max(first, second) >= threshold * Math.min(first, second)) count++
    }
    return count
  }, { before, after, threshold })
}
