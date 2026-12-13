// Run from the repository root on macOS. CaptureRuntimeViewTool front,
// center (0,0,-112), distance 73. Sample the secondary camera's game
// panel, not the auxiliary preview camera's own depth buffer.
import Foundation
import CoreGraphics
import ImageIO

struct Sample: Decodable {
    let x, y: Double
    let channel: Int
}
let folder = URL(fileURLWithPath: "Validation/Fixtures/stencil")
let samples = try JSONDecoder().decode([Sample].self, from: Data(contentsOf: folder.appendingPathComponent("reference.json")))
let source = CGImageSourceCreateWithURL(folder.appendingPathComponent("simulator.jpg") as CFURL, nil)!
let image = CGImageSourceCreateImageAtIndex(source, 0, nil)!
precondition(image.width == 512 && image.height == 384 && samples.count == 70)
let context = CGContext(data: nil, width: 512, height: 384, bitsPerComponent: 8, bytesPerRow: 2048,
    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
context.draw(image, in: CGRect(x: 0, y: 0, width: 512, height: 384))
let bytes = context.data!.assumingMemoryBound(to: UInt8.self)
var counts = [0,0,0], errors = 0
for sample in samples {
    let x = Int(round(255.5 + sample.x * 320 / 1.8))
    let y = Int(round(273.5 - sample.y * 205 / 1.8))
    precondition(x >= 1 && x < 511 && y >= 1 && y < 383)
    var red = 0, green = 0
    for i in -1...1 {
        for j in -1...1 {
            let offset = (y+i)*2048+(x+j)*4
            red += Int(bytes[offset])
            green += Int(bytes[offset+1])
        }
    }
    let channel = green > 9*145 && green > red ? 1 : red > 9*145 ? 2 : 0
    if channel != sample.channel {
        print("Mismatch at \(sample.x), \(sample.y) expected \(sample.channel), received \(channel)")
        errors += 1
    }
    counts[channel] += 1
}
print("Sampled \(samples.count) points. Inside \(counts[1]), outside \(counts[2]), clipped \(counts[0]), mismatches \(errors).")
precondition(errors == 0 && counts.allSatisfy { $0 > 0 })
if CommandLine.arguments.contains("--write") {
    let result: [String: Any] = [
        "probe": "SpriteMask alpha cutoff, two sorting groups, visible inside and outside",
        "runner": "Unity Camera.Render against the Lens Studio Simulator game panel, 3 by 3 pixel averages",
        "samples": samples.count, "inside": counts[1], "outside": counts[2], "clipped": counts[0], "mismatches": errors
    ]
    let data = try JSONSerialization.data(withJSONObject: result, options: [.sortedKeys,.prettyPrinted])
    try (data + Data([10])).write(to: URL(fileURLWithPath: "Validation/stencil.json"), options: .atomic)
}
