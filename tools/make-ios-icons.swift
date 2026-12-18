// Iconos cuadrados y opacos para el iPhone: el casco sobre el fondo oscuro de la app.
import AppKit
let args = CommandLine.arguments
guard args.count >= 3, let src = NSImage(contentsOfFile: args[1]) else { exit(1) }
let out = args[2]
for spec in args[3...] {
    let p = spec.split(separator: ":")
    let size = Int(p[0])!, name = String(p[1])
    guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8,
                                     samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                     colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { print("rep nil"); exit(2) }
    rep.size = NSSize(width: size, height: size)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    NSColor(red: 0.051, green: 0.059, blue: 0.071, alpha: 1).setFill()
    NSRect(x: 0, y: 0, width: size, height: size).fill()
    let pad = Double(size) * 0.08, side = Double(size) - pad * 2
    let scale = min(side / src.size.width, side / src.size.height)
    let w = src.size.width * scale, h = src.size.height * scale
    src.draw(in: NSRect(x: (Double(size) - w) / 2, y: (Double(size) - h) / 2, width: w, height: h),
             from: .zero, operation: .sourceOver, fraction: 1)
    NSGraphicsContext.restoreGraphicsState()
    guard let flat = rep.representation(using: .png, properties: [:]) else { print("png nil"); exit(3) }
    guard let reload = NSBitmapImageRep(data: flat),
          let opaque = reload.converting(to: .genericRGB, renderingIntent: .default),
          let data = opaque.representation(using: .png, properties: [.interlaced: false]) else { print("convert nil"); exit(4) }
    try! data.write(to: URL(fileURLWithPath: out + "/" + name))
    print("· \(name) \(size)px")
}
