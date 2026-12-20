// dmg-background <out.png> <scale>: the DMG window's background, the drag-to-Applications layout (app on the left, an
// arrow, the Applications link on the right) in the icon's navy and periwinkle. Drawn in points on a 640×400 canvas;
// scale 2 makes the @2x file, which electron-builder merges with the 1x into a HiDPI TIFF. The icon and label positions
// here must match package.json's build.dmg (contents x/y, iconSize, iconTextSize). Used by scripts/build-dmg-background.sh.
import AppKit

let a = CommandLine.arguments
let scale = CGFloat(Double(a[2])!)
let W: CGFloat = 640, H: CGFloat = 400
let appX: CGFloat = 180, linkX: CGFloat = 460, iconY: CGFloat = 180, iconSize: CGFloat = 112

let space = CGColorSpace(name: CGColorSpace.sRGB)!
let ctx = CGContext(data: nil, width: Int(W * scale), height: Int(H * scale), bitsPerComponent: 8, bytesPerRow: 0,
                    space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
// Top-left origin in points, like Finder's icon coordinates.
ctx.translateBy(x: 0, y: H * scale)
ctx.scaleBy(x: scale, y: -scale)

func rgb(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ alpha: CGFloat = 1) -> CGColor {
  CGColor(colorSpace: space, components: [r / 255, g / 255, b / 255, alpha])!
}

// Sky: the icon's deep navy, a touch lighter at the top.
let sky = CGGradient(colorsSpace: space, colors: [rgb(14, 26, 104), rgb(5, 11, 58)] as CFArray, locations: [0, 1])!
ctx.drawLinearGradient(sky, start: CGPoint(x: 0, y: 0), end: CGPoint(x: 0, y: H), options: [])

// Clouds: soft lozenges, a shade above the sky.
func cloud(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) {
  let p = CGMutablePath()
  p.addRoundedRect(in: CGRect(x: x, y: y + h * 0.45, width: w, height: h * 0.55), cornerWidth: h * 0.27, cornerHeight: h * 0.27)
  p.addEllipse(in: CGRect(x: x + w * 0.22, y: y, width: w * 0.42, height: h * 0.95))
  p.addEllipse(in: CGRect(x: x + w * 0.5, y: y + h * 0.25, width: w * 0.3, height: h * 0.7))
  ctx.addPath(p)
  ctx.setFillColor(rgb(40, 56, 160, 0.35))
  ctx.fillPath()
}
cloud(34, 62, 170, 50)
cloud(410, 74, 92, 32)
cloud(560, 160, 86, 30)

// Hills: two layered waves across the bottom.
func hill(_ y0: CGFloat, _ c1: CGPoint, _ c2: CGPoint, _ y1: CGFloat, _ color: CGColor) {
  let p = CGMutablePath()
  p.move(to: CGPoint(x: 0, y: y0))
  p.addCurve(to: CGPoint(x: W, y: y1), control1: c1, control2: c2)
  p.addLine(to: CGPoint(x: W, y: H))
  p.addLine(to: CGPoint(x: 0, y: H))
  p.closeSubpath()
  ctx.addPath(p)
  ctx.setFillColor(color)
  ctx.fillPath()
}
hill(270, CGPoint(x: 220, y: 230), CGPoint(x: 420, y: 300), 240, rgb(22, 36, 128, 0.45))
hill(360, CGPoint(x: 200, y: 330), CGPoint(x: 420, y: 320), 350, rgb(28, 44, 140, 0.4))

// Glow behind the app: periwinkle, with a breath of the V's green-cyan at the core.
let glow = CGGradient(colorsSpace: space,
                      colors: [rgb(110, 230, 220, 0.30), rgb(122, 129, 255, 0.30), rgb(122, 129, 255, 0)] as CFArray,
                      locations: [0, 0.35, 1])!
ctx.drawRadialGradient(glow, startCenter: CGPoint(x: appX, y: iconY), startRadius: 0,
                       endCenter: CGPoint(x: appX, y: iconY), endRadius: 130, options: [])

// Arrow from the app to the Applications link.
let ax0 = appX + iconSize / 2 + 26, ax1 = linkX - iconSize / 2 - 26
ctx.setStrokeColor(rgb(255, 255, 255))
ctx.setLineWidth(3)
ctx.setLineCap(.round)
ctx.setLineJoin(.round)
ctx.move(to: CGPoint(x: ax0, y: iconY))
ctx.addLine(to: CGPoint(x: ax1, y: iconY))
ctx.move(to: CGPoint(x: ax1 - 14, y: iconY - 14))
ctx.addLine(to: CGPoint(x: ax1, y: iconY))
ctx.addLine(to: CGPoint(x: ax1 - 14, y: iconY + 14))
ctx.strokePath()

// Label pills: Finder draws the names in dark text, so give each a light backing. Centred on the text as Finder sets it
// (13 pt, measured from a mounted DMG): the midpoint of cap height and baseline sits 18 pt below the icon's bottom edge
// and about 0.75 pt left of the icon's centre.
func pill(_ iconX: CGFloat, _ w: CGFloat) {
  let h: CGFloat = 22, cx = iconX - 0.75, cy = iconY + iconSize / 2 + 18
  ctx.addPath(CGPath(roundedRect: CGRect(x: cx - w / 2, y: cy - h / 2, width: w, height: h),
                     cornerWidth: h / 2, cornerHeight: h / 2, transform: nil))
  ctx.setFillColor(rgb(232, 235, 255, 0.92))
  ctx.fillPath()
}
pill(appX, 88)
pill(linkX, 104)

let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
rep.size = NSSize(width: W, height: H) // 72 dpi at 1x, 144 at 2x
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[1]))
