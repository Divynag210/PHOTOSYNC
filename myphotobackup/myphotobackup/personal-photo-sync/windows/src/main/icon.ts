import { nativeImage } from 'electron'

/** A small "photo" glyph drawn in code, so no binary asset is needed yet. */
export function createIcon(size = 32) {
  const pixels = Buffer.alloc(size * size * 4) // BGRA
  const unit = size / 32
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x / unit
      const py = y / unit
      if (px < 2 || px >= 30 || py < 4 || py >= 28) continue
      const sun = (px - 22) ** 2 + (py - 11) ** 2 < 12
      const hill = py > 24 - Math.max(0, 11 - Math.abs(px - 12)) && py < 25
      const [r, g, b] = sun || hill ? [255, 255, 255] : [0, 103, 192]
      pixels.set([b, g, r, 255], (y * size + x) * 4)
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: size, height: size })
}
