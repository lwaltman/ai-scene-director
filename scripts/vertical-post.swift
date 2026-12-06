// Finishes a Veo clip for the /vertical routes: freezes part of the picture
// and adds a title card. Uses only what ships with macOS.
//
//   swift -O scripts/vertical-post.swift cuts <video.mp4>
//       Lists the moments the picture changes most from one frame to the
//       next, to find where the shots begin and end.
//
//   swift -O scripts/vertical-post.swift render <in.mp4> <out.mp4>
//         [--zoom from,to,x,y,scale]
//         [--freeze from,to,split[,feather]]
//         [--play-until seconds | --play-loop seconds]
//         [--reflect shown,feet0,feet1,squash,opacity] [--subject x,y]
//         [--lift gamma] [--title "TEXT"] [--title-seconds 2]
//       --zoom    Between `from` and `to` (seconds), shows only part of
//                 the picture, enlarged `scale` times: the part whose top
//                 left corner is at `x`,`y` (0 to 1 across and down).
//                 It is applied after --freeze, whose `split` is measured
//                 on the picture as it was filmed.
//       --freeze  Between `from` and `to` (seconds), everything above
//                 `split` (0 to 1 down the frame) is held on the frame at
//                 `from`, while everything below keeps playing. `feather`
//                 (pixels, default 24) is the height of the blend between
//                 the two. The camera must not move in that stretch.
//       --play-until  With --freeze: the part that keeps playing shows the
//                 clip only from `from` up to this moment, slowed down to
//                 last until `to`. For when whatever moves below would
//                 otherwise cross into the held picture before `to`.
//       --play-loop   With --freeze, instead of --play-until: the part that
//                 keeps playing shows the clip from `from` up to this
//                 moment at its real speed, forward then backward, over
//                 and over.
//       --reflect With --freeze: draws moving reflections into the part
//                 that keeps playing. Whatever stands above the line
//                 `feet` in the clip as it really continues is turned
//                 upside down and laid in below the line `shown`, `squash`
//                 times shorter than life and at `opacity` (0 to 1),
//                 fading with distance. `feet` moves from `feet0` at the
//                 start of the freeze to `feet1` at its end, to follow
//                 people walking toward the camera. All lines are 0 to 1
//                 down the frame.
//       --subject With --reflect: a point (0 to 1 across and down) on the
//                 figure standing in front of the water. The reflections
//                 pass behind that figure, found with the subject mask
//                 built into macOS 14 and later. Default 0.5,0.85.
//       --lift    Brightens the playing part during the freeze: a gamma
//                 below 1, such as 0.7. For reflections too dark to read.
//       --title   Adds the text on black after the last frame, for
//                 --title-seconds (default 2). That stretch is silent.
//
// The sound is re-encoded as AAC, with silence added under the title so the
// sound and the picture end together: some players stop when the sound does.

import AVFoundation
import Accelerate
import AppKit
import CoreVideo
import Vision

func fail(_ message: String) -> Never {
  FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
  exit(1)
}

let arguments = Array(CommandLine.arguments.dropFirst())
guard arguments.count >= 2 else {
  fail("usage: vertical-post.swift cuts <video> | render <in> <out> [options]")
}

func open(_ file: String) -> (AVAssetReader, AVAssetReaderTrackOutput, AVAssetTrack, AVAssetTrack?) {
  let asset = AVURLAsset(url: URL(fileURLWithPath: file))
  guard let video = asset.tracks(withMediaType: .video).first else { fail("no video in \(file)") }
  guard let reader = try? AVAssetReader(asset: asset) else { fail("cannot read \(file)") }
  let output = AVAssetReaderTrackOutput(
    track: video,
    outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
  )
  reader.add(output)
  return (reader, output, video, asset.tracks(withMediaType: .audio).first)
}

// --- cuts -------------------------------------------------------------------

if arguments[0] == "cuts" {
  let (reader, output, _, _) = open(arguments[1])
  reader.startReading()
  var previous: [UInt8] = []
  var changes: [(Double, Double)] = []
  while let sample = output.copyNextSampleBuffer(), let buffer = CMSampleBufferGetImageBuffer(sample) {
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    let base = CVPixelBufferGetBaseAddress(buffer)!.assumingMemoryBound(to: UInt8.self)
    let rowBytes = CVPixelBufferGetBytesPerRow(buffer)
    var now: [UInt8] = []
    for y in stride(from: 0, to: CVPixelBufferGetHeight(buffer), by: 16) {
      for x in stride(from: 0, to: CVPixelBufferGetWidth(buffer), by: 16) {
        now.append(base[y * rowBytes + x * 4 + 1])
      }
    }
    CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
    if previous.count == now.count {
      var total = 0
      for index in 0..<now.count { total += abs(Int(now[index]) - Int(previous[index])) }
      changes.append((CMSampleBufferGetPresentationTimeStamp(sample).seconds, Double(total) / Double(now.count)))
    }
    previous = now
  }
  for (time, change) in changes.sorted(by: { $0.1 > $1.1 }).prefix(6).sorted(by: { $0.0 < $1.0 }) {
    print(String(format: "%.3fs  change %.1f", time, change))
  }
  exit(0)
}

// --- render -----------------------------------------------------------------

guard arguments[0] == "render", arguments.count >= 3 else { fail("unknown command \(arguments[0])") }

var freeze: (from: Double, to: Double, split: Double, feather: Int)?
var playUntil: Double?
var playLoop: Double?
var reflect: (shown: Double, feet0: Double, feet1: Double, squash: Double, opacity: Double)?
var subject = (x: 0.5, y: 0.85)
var zoom: (from: Double, to: Double, x: Double, y: Double, scale: Double)?
var lift: Double?
var title: String?
var titleSeconds = 2.0
var index = 3
while index + 1 < arguments.count {
  let value = arguments[index + 1]
  switch arguments[index] {
  case "--freeze":
    let parts = value.split(separator: ",").compactMap { Double($0) }
    guard parts.count >= 3 else { fail("--freeze takes from,to,split[,feather]") }
    freeze = (parts[0], parts[1], parts[2], parts.count > 3 ? Int(parts[3]) : 24)
  case "--play-until": playUntil = Double(value)
  case "--play-loop": playLoop = Double(value)
  case "--reflect":
    let parts = value.split(separator: ",").compactMap { Double($0) }
    guard parts.count == 5, parts[3] >= 1 else { fail("--reflect takes shown,feet0,feet1,squash,opacity") }
    reflect = (parts[0], parts[1], parts[2], parts[3], parts[4])
  case "--subject":
    let parts = value.split(separator: ",").compactMap { Double($0) }
    guard parts.count == 2 else { fail("--subject takes x,y") }
    subject = (parts[0], parts[1])
  case "--zoom":
    let parts = value.split(separator: ",").compactMap { Double($0) }
    guard parts.count == 5, parts[4] >= 1 else { fail("--zoom takes from,to,x,y,scale") }
    zoom = (parts[0], parts[1], parts[2], parts[3], parts[4])
  case "--lift": lift = Double(value)
  case "--title": title = value
  case "--title-seconds": titleSeconds = Double(value) ?? 2
  default: fail("unknown option \(arguments[index])")
  }
  index += 2
}

let (reader, videoOutput, videoTrack, audioTrack) = open(arguments[1])
let width = Int(videoTrack.naturalSize.width)
let height = Int(videoTrack.naturalSize.height)
let rate = Int32(videoTrack.nominalFrameRate.rounded())
let frameTime = CMTime(value: 1, timescale: rate)

var audioOutput: AVAssetReaderTrackOutput?
if let audioTrack {
  let output = AVAssetReaderTrackOutput(
    track: audioTrack,
    outputSettings: [
      AVFormatIDKey: kAudioFormatLinearPCM,
      AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false,
      AVLinearPCMIsBigEndianKey: false,
      AVLinearPCMIsNonInterleaved: false,
    ]
  )
  reader.add(output)
  audioOutput = output
}

let outURL = URL(fileURLWithPath: arguments[2])
try? FileManager.default.removeItem(at: outURL)
guard let writer = try? AVAssetWriter(outputURL: outURL, fileType: .mp4) else { fail("cannot write \(arguments[2])") }
let videoInput = AVAssetWriterInput(
  mediaType: .video,
  outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: width,
    AVVideoHeightKey: height,
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 14_000_000],
  ]
)
let adaptor = AVAssetWriterInputPixelBufferAdaptor(
  assetWriterInput: videoInput,
  sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: width,
    kCVPixelBufferHeightKey as String: height,
  ]
)
writer.add(videoInput)
var audioInput: AVAssetWriterInput?
if let audioTrack, let format = audioTrack.formatDescriptions.first {
  let recorded = CMAudioFormatDescriptionGetStreamBasicDescription(format as! CMAudioFormatDescription)?.pointee
  let input = AVAssetWriterInput(
    mediaType: .audio,
    outputSettings: [
      AVFormatIDKey: kAudioFormatMPEG4AAC,
      AVSampleRateKey: recorded?.mSampleRate ?? 48_000,
      AVNumberOfChannelsKey: Int(recorded?.mChannelsPerFrame ?? 2),
      AVEncoderBitRateKey: 192_000,
    ]
  )
  writer.add(input)
  audioInput = input
}

guard reader.startReading() else { fail("cannot start reading: \(String(describing: reader.error))") }
guard writer.startWriting() else { fail("cannot start writing: \(String(describing: writer.error))") }
writer.startSession(atSourceTime: .zero)

func newBuffer() -> CVPixelBuffer {
  var buffer: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &buffer)
  guard let buffer else { fail("out of pixel buffers") }
  return buffer
}

// The held picture, as tightly packed BGRA rows, and when it was taken.
var held: [UInt8] = []
var heldTime = 0.0
// The playing part (the rows from the top of the blend down) of the frames
// read during the freeze, oldest first.
var played: [(time: Double, rows: [UInt8])] = []
var curve: [UInt8] = []
if let lift {
  curve = (0..<256).map { UInt8(min(255, (pow(Double($0) / 255, lift) * 255).rounded())) }
}
// One byte per pixel: 255 where the figure in front hides the reflections,
// 0 where they show.
var cover: [UInt8] = []

// Where the figure at `subject` is in a frame, a little wider than the
// figure itself so no reflection shows along its edge.
func figure(in buffer: CVPixelBuffer) -> [UInt8] {
  let handler = VNImageRequestHandler(cvPixelBuffer: buffer, options: [:])
  let request = VNGenerateForegroundInstanceMaskRequest()
  guard (try? handler.perform([request])) != nil, let found = request.results?.first else { return [] }
  let labels = found.instanceMask
  CVPixelBufferLockBaseAddress(labels, .readOnly)
  let labelsWide = CVPixelBufferGetWidth(labels)
  let labelsHigh = CVPixelBufferGetHeight(labels)
  let labelBytes = CVPixelBufferGetBaseAddress(labels)!.assumingMemoryBound(to: UInt8.self)
  let label = Int(labelBytes[
    min(labelsHigh - 1, Int(subject.y * Double(labelsHigh))) * CVPixelBufferGetBytesPerRow(labels)
      + min(labelsWide - 1, Int(subject.x * Double(labelsWide)))
  ])
  CVPixelBufferUnlockBaseAddress(labels, .readOnly)
  guard label > 0,
    let mask = try? found.generateScaledMaskForImage(forInstances: IndexSet(integer: label), from: handler)
  else { return [] }

  CVPixelBufferLockBaseAddress(mask, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(mask, .readOnly) }
  let maskWide = CVPixelBufferGetWidth(mask)
  let maskHigh = CVPixelBufferGetHeight(mask)
  let maskRow = CVPixelBufferGetBytesPerRow(mask)
  let maskBytes = CVPixelBufferGetBaseAddress(mask)!
  var sharp = [UInt8](repeating: 0, count: width * height)
  for y in 0..<height {
    let line = (maskBytes + min(maskHigh - 1, y * maskHigh / height) * maskRow).assumingMemoryBound(to: Float32.self)
    for x in 0..<width where line[min(maskWide - 1, x * maskWide / width)] > 0.3 { sharp[y * width + x] = 255 }
  }
  // Blurring and then strengthening the mask spreads it outward.
  var spread = [UInt8](repeating: 0, count: width * height)
  sharp.withUnsafeMutableBytes { sharpBytes in
    spread.withUnsafeMutableBytes { spreadBytes in
      var source = vImage_Buffer(data: sharpBytes.baseAddress, height: vImagePixelCount(height), width: vImagePixelCount(width), rowBytes: width)
      var result = vImage_Buffer(data: spreadBytes.baseAddress, height: vImagePixelCount(height), width: vImagePixelCount(width), rowBytes: width)
      vImageBoxConvolve_Planar8(&source, &result, nil, 0, 0, 13, 13, 0, vImage_Flags(kvImageEdgeExtend))
    }
  }
  return spread.map { UInt8(min(255, Int($0) * 4)) }
}

func process(_ source: CVPixelBuffer, at seconds: Double) -> CVPixelBuffer {
  let result = newBuffer()
  CVPixelBufferLockBaseAddress(source, .readOnly)
  CVPixelBufferLockBaseAddress(result, [])
  defer {
    CVPixelBufferUnlockBaseAddress(source, .readOnly)
    CVPixelBufferUnlockBaseAddress(result, [])
  }
  let from = CVPixelBufferGetBaseAddress(source)!.assumingMemoryBound(to: UInt8.self)
  let to = CVPixelBufferGetBaseAddress(result)!.assumingMemoryBound(to: UInt8.self)
  let fromRow = CVPixelBufferGetBytesPerRow(source)
  let toRow = CVPixelBufferGetBytesPerRow(result)
  let row = width * 4

  for y in 0..<height { memcpy(to + y * toRow, from + y * fromRow, row) }
  guard let freeze, seconds >= freeze.from, seconds < freeze.to else { return result }

  let middle = Int(freeze.split * Double(height))
  let top = max(0, middle - freeze.feather / 2)
  let bottom = min(height, middle + freeze.feather / 2)
  if held.isEmpty {
    heldTime = seconds
    held = [UInt8](repeating: 0, count: row * height)
    held.withUnsafeMutableBytes { bytes in
      for y in 0..<height { memcpy(bytes.baseAddress! + y * row, from + y * fromRow, row) }
    }
    if reflect != nil {
      cover = figure(in: source)
      if cover.isEmpty {
        FileHandle.standardError.write("no figure found at --subject, so no reflections are drawn\n".data(using: .utf8)!)
      }
    }
  }

  // Keep this frame's playing part, then work out which moment of the clip
  // the playing part should show now: this one, or an earlier one if it is
  // being slowed down or looped.
  let until = min(playLoop ?? playUntil ?? freeze.to, freeze.to)
  if seconds <= until {
    var rows = [UInt8](repeating: 0, count: row * (height - top))
    rows.withUnsafeMutableBytes { bytes in
      for y in top..<height { memcpy(bytes.baseAddress! + (y - top) * row, from + y * fromRow, row) }
    }
    played.append((seconds, rows))
  }
  let span = until - heldTime
  var showing = heldTime + (seconds - heldTime) * span / (freeze.to - heldTime)
  if playLoop != nil, span > 0 {
    let phase = (seconds - heldTime).truncatingRemainder(dividingBy: span * 2)
    showing = heldTime + (phase <= span ? phase : span * 2 - phase)
  }
  var at = 0
  while at + 1 < played.count, played[at + 1].time <= showing { at += 1 }
  let earlier = played[at]
  let later = at + 1 < played.count ? played[at + 1] : played[at]
  // How far `showing` is from the earlier frame to the later, out of 256.
  let along = later.time > earlier.time
    ? max(0, min(256, Int((showing - earlier.time) / (later.time - earlier.time) * 256)))
    : 0

  // The reflections: the clip as it really is now, above the line the
  // walkers' feet have reached, upside down and softened.
  var mirror: UnsafeMutablePointer<UInt8>?
  var mirrorRows = 0
  var shown = height
  if let reflect, !cover.isEmpty {
    let progress = (seconds - heldTime) / max(0.001, freeze.to - heldTime)
    let feet = Int((reflect.feet0 + (reflect.feet1 - reflect.feet0) * progress) * Double(height))
    shown = max(top, Int(reflect.shown * Double(height)))
    mirrorRows = max(0, min(feet, Int(Double(height - shown) * reflect.squash) + 1))
    if mirrorRows > 0 {
      let flipped = UnsafeMutablePointer<UInt8>.allocate(capacity: row * mirrorRows)
      let soft = UnsafeMutablePointer<UInt8>.allocate(capacity: row * mirrorRows)
      for j in 0..<mirrorRows { memcpy(flipped + j * row, from + (feet - 1 - j) * fromRow, row) }
      var sharp = vImage_Buffer(data: flipped, height: vImagePixelCount(mirrorRows), width: vImagePixelCount(width), rowBytes: row)
      var blurred = vImage_Buffer(data: soft, height: vImagePixelCount(mirrorRows), width: vImagePixelCount(width), rowBytes: row)
      vImageBoxConvolve_ARGB8888(&sharp, &blurred, nil, 0, 0, 9, 5, nil, vImage_Flags(kvImageEdgeExtend))
      flipped.deallocate()
      mirror = soft
    }
  }
  defer { mirror?.deallocate() }
  let fadeRows = Double(height) * 0.35

  held.withUnsafeBytes { stillBytes in
    earlier.rows.withUnsafeBytes { earlierBytes in
      later.rows.withUnsafeBytes { laterBytes in
        cover.withUnsafeBufferPointer { covered in
          let still = stillBytes.baseAddress!.assumingMemoryBound(to: UInt8.self)
          let first = earlierBytes.baseAddress!.assumingMemoryBound(to: UInt8.self)
          let second = laterBytes.baseAddress!.assumingMemoryBound(to: UInt8.self)
          for y in 0..<top { memcpy(to + y * toRow, still + y * row, row) }
          for y in top..<height {
            // 0 at the top of the blend (all still) to 256 below it (all playing).
            let playing = y >= bottom ? 256 : (y - top) * 256 / max(1, bottom - top)
            let line = to + y * toRow
            let stillLine = still + y * row
            let firstLine = first + (y - top) * row
            let secondLine = second + (y - top) * row

            // How strongly this row shows the reflections, out of 256, the
            // row of them it shows, and how far a ripple pushes it sideways.
            var strength = 0
            var mirrorLine = line
            var ripple = 0
            if let reflect, let mirror, y >= shown {
              let j = Int(Double(y - shown) * reflect.squash)
              if j < mirrorRows {
                strength = Int(reflect.opacity * max(0, 1 - Double(y - shown) / fadeRows) * 256)
                mirrorLine = mirror + j * row
                ripple = Int((3 * sin(Double(y) / 9 + seconds * 6)).rounded())
              }
            }

            for x in 0..<width {
              let seen = strength > 0 ? strength * (255 - Int(covered[y * width + x])) / 255 : 0
              let rippled = max(0, min(width - 1, x + ripple)) * 4
              for channel in 0..<4 {
                let i = x * 4 + channel
                var live = (Int(firstLine[i]) * (256 - along) + Int(secondLine[i]) * along) >> 8
                if channel < 3 {
                  if !curve.isEmpty { live = Int(curve[live]) }
                  if seen > 0 { live = (live * (256 - seen) + Int(mirrorLine[rippled + channel]) * seen) >> 8 }
                }
                line[i] = UInt8((Int(stillLine[i]) * (256 - playing) + live * playing) >> 8)
              }
            }
          }
        }
      }
    }
  }
  return result
}

// The picture enlarged to show only the part --zoom names, when it applies.
func zoomed(_ source: CVPixelBuffer, at seconds: Double) -> CVPixelBuffer {
  guard let zoom, seconds >= zoom.from, seconds < zoom.to else { return source }
  let result = newBuffer()
  CVPixelBufferLockBaseAddress(source, .readOnly)
  CVPixelBufferLockBaseAddress(result, [])
  defer {
    CVPixelBufferUnlockBaseAddress(source, .readOnly)
    CVPixelBufferUnlockBaseAddress(result, [])
  }
  let from = CVPixelBufferGetBaseAddress(source)!.assumingMemoryBound(to: UInt8.self)
  let fromRow = CVPixelBufferGetBytesPerRow(source)
  let partWidth = min(width, Int(Double(width) / zoom.scale))
  let partHeight = min(height, Int(Double(height) / zoom.scale))
  let left = max(0, min(width - partWidth, Int(zoom.x * Double(width))))
  let upper = max(0, min(height - partHeight, Int(zoom.y * Double(height))))
  var part = vImage_Buffer(
    data: from + upper * fromRow + left * 4,
    height: vImagePixelCount(partHeight),
    width: vImagePixelCount(partWidth),
    rowBytes: fromRow
  )
  var whole = vImage_Buffer(
    data: CVPixelBufferGetBaseAddress(result),
    height: vImagePixelCount(height),
    width: vImagePixelCount(width),
    rowBytes: CVPixelBufferGetBytesPerRow(result)
  )
  vImageScale_ARGB8888(&part, &whole, nil, vImage_Flags(kvImageHighQualityResampling))
  return result
}

// The title on black; `strength` (0 to 1) fades it in.
func titleCard(_ text: String, strength: Double) -> CVPixelBuffer {
  let result = newBuffer()
  CVPixelBufferLockBaseAddress(result, [])
  defer { CVPixelBufferUnlockBaseAddress(result, []) }
  guard let context = CGContext(
    data: CVPixelBufferGetBaseAddress(result),
    width: width,
    height: height,
    bitsPerComponent: 8,
    bytesPerRow: CVPixelBufferGetBytesPerRow(result),
    space: CGColorSpaceCreateDeviceRGB(),
    bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
  ) else { fail("cannot draw the title") }
  context.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
  context.fill(CGRect(x: 0, y: 0, width: width, height: height))

  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
  // Sized so the text spans about three quarters of the frame.
  var size = CGFloat(width) * 0.06
  let font = { (size: CGFloat) in NSFont(name: "HelveticaNeue-Bold", size: size) ?? NSFont.boldSystemFont(ofSize: size) }
  func styled(_ color: NSColor, glow: Bool) -> NSAttributedString {
    var attributes: [NSAttributedString.Key: Any] = [.font: font(size), .kern: size * 0.3, .foregroundColor: color]
    if glow {
      let shadow = NSShadow()
      shadow.shadowColor = color.withAlphaComponent(0.6 * strength)
      shadow.shadowBlurRadius = size * 0.5
      attributes[.shadow] = shadow
    }
    return NSAttributedString(string: text, attributes: attributes)
  }
  let cyan = NSColor(srgbRed: 0.435, green: 0.949, blue: 1, alpha: strength)
  let magenta = NSColor(srgbRed: 1, green: 0.239, blue: 0.604, alpha: strength)
  let measured = styled(cyan, glow: false).size().width - size * 0.3
  size *= min(1, CGFloat(width) * 0.78 / measured)
  let textSize = styled(cyan, glow: false).size()
  let x = (CGFloat(width) - (textSize.width - size * 0.3)) / 2
  let y = (CGFloat(height) - textSize.height) / 2
  styled(magenta, glow: false).draw(at: NSPoint(x: x + size * 0.05, y: y))
  styled(cyan, glow: true).draw(at: NSPoint(x: x, y: y))
  NSGraphicsContext.restoreGraphicsState()
  return result
}

let finished = DispatchGroup()
var lastTime = CMTime.zero
var titleFrame = 0
let titleFrames = title == nil ? 0 : Int((titleSeconds * Double(rate)).rounded())

finished.enter()
videoInput.requestMediaDataWhenReady(on: DispatchQueue(label: "video")) {
  while videoInput.isReadyForMoreMediaData {
    if let sample = videoOutput.copyNextSampleBuffer() {
      guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
      lastTime = CMSampleBufferGetPresentationTimeStamp(sample)
      let frame = zoomed(process(buffer, at: lastTime.seconds), at: lastTime.seconds)
      adaptor.append(frame, withPresentationTime: lastTime)
    } else if titleFrame < titleFrames, let title {
      titleFrame += 1
      lastTime = CMTimeAdd(lastTime, frameTime)
      // Black for a beat, then the title fades in over a third of a second.
      let since = Double(titleFrame) / Double(rate) - 0.25
      adaptor.append(titleCard(title, strength: max(0, min(1, since / 0.33))), withPresentationTime: lastTime)
    } else {
      videoInput.markAsFinished()
      finished.leave()
      return
    }
  }
}

// A stretch of silence in the same form as the sound read from the clip.
func silence(_ frames: Int, at time: CMTime, like format: CMAudioFormatDescription) -> CMSampleBuffer? {
  guard let layout = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee else { return nil }
  let bytes = frames * Int(layout.mBytesPerFrame)
  var block: CMBlockBuffer?
  CMBlockBufferCreateWithMemoryBlock(
    allocator: nil, memoryBlock: nil, blockLength: bytes, blockAllocator: nil, customBlockSource: nil,
    offsetToData: 0, dataLength: bytes, flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &block
  )
  guard let block else { return nil }
  CMBlockBufferFillDataBytes(with: 0, blockBuffer: block, offsetIntoDestination: 0, dataLength: bytes)
  var sample: CMSampleBuffer?
  CMAudioSampleBufferCreateReadyWithPacketDescriptions(
    allocator: nil, dataBuffer: block, formatDescription: format, sampleCount: frames,
    presentationTimeStamp: time, packetDescriptions: nil, sampleBufferOut: &sample
  )
  return sample
}

if let audioInput, let audioOutput {
  finished.enter()
  var soundEnd = CMTime.zero
  var soundFormat: CMAudioFormatDescription?
  // How many frames of silence are still to be added under the title.
  var quiet = -1
  audioInput.requestMediaDataWhenReady(on: DispatchQueue(label: "audio")) {
    while audioInput.isReadyForMoreMediaData {
      if quiet < 0, let sample = audioOutput.copyNextSampleBuffer() {
        soundEnd = CMTimeAdd(CMSampleBufferGetPresentationTimeStamp(sample), CMSampleBufferGetDuration(sample))
        soundFormat = CMSampleBufferGetFormatDescription(sample)
        audioInput.append(sample)
        continue
      }
      if quiet < 0 {
        let perSecond = soundFormat.flatMap { CMAudioFormatDescriptionGetStreamBasicDescription($0)?.pointee.mSampleRate } ?? 0
        quiet = Int(Double(titleFrames) / Double(rate) * perSecond)
      }
      if quiet > 0, let soundFormat, let sample = silence(min(quiet, 4800), at: soundEnd, like: soundFormat) {
        quiet -= min(quiet, 4800)
        soundEnd = CMTimeAdd(soundEnd, CMSampleBufferGetDuration(sample))
        audioInput.append(sample)
      } else {
        audioInput.markAsFinished()
        finished.leave()
        return
      }
    }
  }
}

finished.wait()
writer.endSession(atSourceTime: CMTimeAdd(lastTime, frameTime))
let closed = DispatchSemaphore(value: 0)
writer.finishWriting { closed.signal() }
closed.wait()
guard writer.status == .completed else { fail("failed: \(String(describing: writer.error))") }
print("wrote \(arguments[2])")
