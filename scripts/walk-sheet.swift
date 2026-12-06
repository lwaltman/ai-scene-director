// Tools for turning a still character sprite into an animated sprite sheet.
//
//   swift scripts/walk-sheet.swift compose <sprite.png> <out.jpg>
//       Puts a transparent sprite on a plain 1280x720 background, as the
//       first and last frame for a video model.
//
//   swift scripts/walk-sheet.swift sheet <video.mp4> <out.png> <frames> <cellW> <cellH> [columns] [from] [to]
//       Takes evenly spaced frames from the video, cuts the character out of
//       each with the subject mask built into macOS 14 and later, and packs
//       them into one sheet. Each frame is placed with its head over the
//       middle of the cell, so a character that drifts sideways in the video
//       still animates on the spot and a streaming coat does not pull the
//       body about. Heights are kept as filmed, measured from the lowest
//       point the feet reach, so the bounce of a run survives: without it a
//       run seen from the front or back reads as a glide. Every frame is
//       drawn at the
//       same scale. `from` and `to` (0 to 1) take the frames from part of
//       the clip, to leave out a character getting up to speed.

import AVFoundation
import AppKit
import CoreImage
import Vision

func fail(_ message: String) -> Never {
  FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
  exit(1)
}

let arguments = CommandLine.arguments
guard arguments.count >= 4 else { fail("usage: walk-sheet.swift compose|sheet ...") }
let context = CIContext()
let srgb = CGColorSpace(name: CGColorSpace.sRGB)!

func bitmap(_ width: Int, _ height: Int) -> CGContext {
  CGContext(
    data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
    space: srgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
}

func writePNG(_ image: CGImage, _ path: String) {
  let rep = NSBitmapImageRep(cgImage: image)
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

if arguments[1] == "compose" {
  guard let source = NSImage(contentsOfFile: arguments[2])?.cgImage(forProposedRect: nil, context: nil, hints: nil)
  else { fail("could not read \(arguments[2])") }
  let width = 1280, height = 720
  let canvas = bitmap(width, height)
  canvas.setFillColor(CGColor(srgbRed: 0.80, green: 0.81, blue: 0.82, alpha: 1))
  canvas.fill(CGRect(x: 0, y: 0, width: width, height: height))
  // The character stands in the middle, a little over two thirds of the height.
  let tall = 500.0
  let scale = tall / Double(source.height)
  let wide = Double(source.width) * scale
  canvas.interpolationQuality = .high
  canvas.draw(source, in: CGRect(x: (Double(width) - wide) / 2, y: (Double(height) - tall) / 2, width: wide, height: tall))
  let rep = NSBitmapImageRep(cgImage: canvas.makeImage()!)
  try! rep.representation(using: .jpeg, properties: [.compressionFactor: 0.92])!
    .write(to: URL(fileURLWithPath: arguments[3]))
  print("composed \(width)x\(height)")
  exit(0)
}

guard arguments[1] == "sheet", arguments.count >= 7 else { fail("usage: walk-sheet.swift sheet <video> <out.png> <frames> <cellW> <cellH> [columns]") }
let count = Int(arguments[4])!
let cellW = Int(arguments[5])!
let cellH = Int(arguments[6])!
let columns = arguments.count > 7 ? Int(arguments[7])! : 8
let from = arguments.count > 8 ? Double(arguments[8])! : 0
let to = arguments.count > 9 ? Double(arguments[9])! : 1

let asset = AVURLAsset(url: URL(fileURLWithPath: arguments[2]))
let generator = AVAssetImageGenerator(asset: asset)
generator.appliesPreferredTrackTransform = true
generator.requestedTimeToleranceBefore = .zero
generator.requestedTimeToleranceAfter = .zero
let seconds = CMTimeGetSeconds(asset.duration)

struct Cut {
  let image: CGImage
  /// The character's bounds within the frame, in pixels, origin at the top left.
  let box: CGRect
  /// The middle of the head, across the frame, in pixels.
  let headX: Double
}

func cut(_ frame: CGImage) -> Cut? {
  let handler = VNImageRequestHandler(cgImage: frame)
  let request = VNGenerateForegroundInstanceMaskRequest()
  guard (try? handler.perform([request])) != nil, let result = request.results?.first,
    let masked = try? result.generateMaskedImage(
      ofInstances: result.allInstances, from: handler, croppedToInstancesExtent: false)
  else { return nil }
  let image = CIImage(cvPixelBuffer: masked)
  guard let rendered = context.createCGImage(image, from: image.extent, format: .RGBA8, colorSpace: srgb) else { return nil }
  // Find the character's bounds from the alpha channel.
  let width = rendered.width, height = rendered.height
  let scan = bitmap(width, height)
  scan.draw(rendered, in: CGRect(x: 0, y: 0, width: width, height: height))
  guard let data = scan.data else { return nil }
  let pixels = data.bindMemory(to: UInt8.self, capacity: width * height * 4)
  let stride = scan.bytesPerRow
  var minX = width, maxX = -1, minY = height, maxY = -1
  for y in 0..<height {
    for x in 0..<width where pixels[y * stride + x * 4 + 3] > 40 {
      if x < minX { minX = x }
      if x > maxX { maxX = x }
      if y < minY { minY = y }
      if y > maxY { maxY = y }
    }
  }
  guard maxX > minX, maxY > minY else { return nil }
  // The head: the middle of what is opaque in the top eighth of the figure.
  let headRows = max(2, (maxY - minY) / 8)
  var sum = 0.0, seen = 0.0
  for y in minY..<(minY + headRows) {
    for x in minX...maxX where pixels[y * stride + x * 4 + 3] > 40 {
      sum += Double(x)
      seen += 1
    }
  }
  let headX = seen > 0 ? sum / seen : Double(minX + maxX) / 2
  return Cut(
    image: rendered,
    box: CGRect(x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1),
    headX: headX)
}

var cuts: [Cut] = []
for index in 0..<count {
  let part = from + (to - from) * Double(index) / Double(count)
  let time = CMTime(seconds: seconds * part, preferredTimescale: 600)
  guard let frame = try? generator.copyCGImage(at: time, actualTime: nil) else { continue }
  if let made = cut(frame) {
    cuts.append(made)
  } else if let last = cuts.last {
    // No character found in this frame: hold the one before.
    cuts.append(last)
  }
}
guard !cuts.isEmpty else { fail("no character found in any frame") }

// One scale for every frame, so the character never changes size.
// The furthest anything reaches to either side of the head sets the width needed.
let reach = cuts.map { max($0.headX - Double($0.box.minX), Double($0.box.maxX) - $0.headX) }.max()!
// The floor is the lowest the feet get; the figure's full height runs from
// there to the highest the head gets.
let floorY = Double(cuts.map { $0.box.maxY }.max()!)
let tallest = floorY - Double(cuts.map { $0.box.minY }.min()!)
let scale = min(Double(cellW - 4) / (reach * 2), Double(cellH - 4) / tallest)
let rows = (cuts.count + columns - 1) / columns
let sheet = bitmap(columns * cellW, rows * cellH)
sheet.interpolationQuality = .high
for (index, item) in cuts.enumerated() {
  let column = index % columns
  let row = index / columns
  guard let part = item.image.cropping(to: item.box) else { continue }
  let wide = Double(item.box.width) * scale
  let tall = Double(item.box.height) * scale
  // Head over the middle of the cell; feet as far above its bottom edge as
  // they were above the floor. CoreGraphics counts rows from the bottom.
  let x = Double(column * cellW) + Double(cellW) / 2 - (item.headX - Double(item.box.minX)) * scale
  let lift = (floorY - Double(item.box.maxY)) * scale
  let y = Double((rows - 1 - row) * cellH) + 2 + lift
  sheet.draw(part, in: CGRect(x: x, y: y, width: wide, height: tall))
}
writePNG(sheet.makeImage()!, arguments[3])
print("\(cuts.count) frames, \(columns)x\(rows) cells of \(cellW)x\(cellH), from \(String(format: "%.1f", seconds))s")
