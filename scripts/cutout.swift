// Cuts the subject out of an image and saves it as a transparent PNG.
//
//   swift scripts/cutout.swift <input image> <output.png> [longest side in px]
//
// Uses the subject mask built into macOS 14 and later (the same one behind
// "Copy Subject" in Preview), which copes with fur and soft edges. The
// result is cropped to the subject.

import AppKit
import CoreImage
import Vision

let arguments = CommandLine.arguments
guard arguments.count >= 3 else {
  FileHandle.standardError.write("usage: cutout.swift <input> <output.png> [size]\n".data(using: .utf8)!)
  exit(2)
}
let longest = arguments.count > 3 ? CGFloat(Double(arguments[3]) ?? 0) : 0

guard let source = CIImage(contentsOf: URL(fileURLWithPath: arguments[1])) else {
  FileHandle.standardError.write("could not read \(arguments[1])\n".data(using: .utf8)!)
  exit(1)
}
let handler = VNImageRequestHandler(ciImage: source)
let request = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([request])
guard let result = request.results?.first else {
  FileHandle.standardError.write("no subject found\n".data(using: .utf8)!)
  exit(1)
}
let buffer = try result.generateMaskedImage(
  ofInstances: result.allInstances,
  from: handler,
  croppedToInstancesExtent: true
)
var image = CIImage(cvPixelBuffer: buffer)
if longest > 0 {
  let scale = longest / max(image.extent.width, image.extent.height)
  if scale < 1 {
    image = image.applyingFilter(
      "CILanczosScaleTransform",
      parameters: [kCIInputScaleKey: scale, kCIInputAspectRatioKey: 1.0]
    )
  }
}
let context = CIContext()
try context.writePNGRepresentation(
  of: image,
  to: URL(fileURLWithPath: arguments[2]),
  format: .RGBA8,
  colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!
)
print("\(Int(image.extent.width))x\(Int(image.extent.height))")
