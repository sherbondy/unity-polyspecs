// macOS. Compare the chart emitted by LightTrials.cs to a local Lens Studio
// CaptureRuntimeViewTool JPEG. Front view, center (0,0,-112), distance 73.
// --normals or --shadows selects NormalTrials.cs or ShadowTrials.cs. Front view, center (0,-16,-112), distance 52.
// Recalibrate against chart bounds before changing viewport or simulator.
import Foundation
import CoreGraphics
import ImageIO

struct Sample: Decodable {
    let x, y: Double
    let r, g, b: Int
}
let normals = CommandLine.arguments.contains("--normals")
let shadows = CommandLine.arguments.contains("--shadows")
precondition(!shadows || !normals)
let zoomed = normals || shadows
let label = shadows ? "shadows" : normals ? "normals" : "lights"
let dir = URL(fileURLWithPath: "Validation/Fixtures/" + label)
let reference = try JSONDecoder().decode([Sample].self, from: Data(contentsOf: dir.appendingPathComponent("reference.json")))
let source = CGImageSourceCreateWithURL(dir.appendingPathComponent("simulator.jpg") as CFURL, nil)!
let image = CGImageSourceCreateImageAtIndex(source, 0, nil)!
let width = image.width, height = image.height
precondition(width == 512 && height == 384 && reference.count == 48)
let color = CGColorSpace(name: CGColorSpace.sRGB)!
let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
    space: color, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
let pixels = ctx.data!.assumingMemoryBound(to: UInt8.self)
var rows = [[String: Any]](), errors = [Int]()
for point in reference {
    let u = Int(round(256 + point.x * (zoomed ? 37.5 : 32)))
    let v = Int(round((zoomed ? 228 : 274) - point.y * (zoomed ? 24 : 20.5)))
    precondition(u > 0 && u + 1 < width && v > 0 && v + 1 < height)
    var rgb = [0, 0, 0]
    for j in -1...1 {
        for i in -1...1 {
            let offset = ((v + j) * width + u + i) * 4
            for c in 0..<3 { rgb[c] += Int(pixels[offset+c]) }
        }
    }
    let actual = rgb.map { $0 / 9 }, expected = [point.r, point.g, point.b]
    rows.append(["x": point.x, "y": point.y, "unity": expected, "simulator": actual])
    errors += zip(expected, actual).map { abs($0 - $1) }
}
let mean = Double(errors.reduce(0,+)) / Double(errors.count), maximum = errors.max()!
let data: [String: Any] = [
    "probe": shadows ? "Linear URP 2D, cast and self shadows, partial strength, normal light and disabled control" : normals ? "Linear URP 2D, four normal directions, flat reference lamp and unlit control" : "Linear URP 2D, global, point, red-channel additive mask and unlit control",
    "runner": "Lens Studio Simulator, 3 by 3 pixel averages from the front runtime view",
    "samples": rows.count, "channels": errors.count, "maxChannelError": maximum,
    "meanAbsoluteChannelError": mean, "scale": 255, "rows": rows
]
let json = try JSONSerialization.data(withJSONObject: data, options: [.sortedKeys, .prettyPrinted])
print("Samples \(rows.count)  mean \(mean)  maximum \(maximum)")
precondition(mean < 2 && maximum <= 6, "Check chart alignment, texture masks and transfer functions.")
if CommandLine.arguments.contains("--write") {
    try (json + Data([10])).write(to: URL(fileURLWithPath: shadows ? "Validation/shadows.json" : normals ? "Validation/normals.json" : "Validation/lighting.json"), options: .atomic)
}
