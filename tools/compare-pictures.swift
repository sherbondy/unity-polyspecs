// Compare every foreground pixel (union of both views), including edges,
// so a shifted or missing tile cannot disappear in background averages.
import Foundation
import CoreGraphics
import ImageIO
import CryptoKit

let args=CommandLine.arguments
let masks=args.contains("--masks")
let root="Validation/Fixtures/"+(masks ? "canvas-masks/" : "pictures/")
let w=768,h=576
let colorSpace=CGColorSpace(name:CGColorSpace.sRGB)!
struct Image {
    let pixels:[UInt8],hash:String
    init(_ path:String) throws {
        let file=URL(fileURLWithPath:root+path+".png")
        let data=try Data(contentsOf:file)
        hash=SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
        let source=CGImageSourceCreateWithURL(file as CFURL,nil)!
        let image=CGImageSourceCreateImageAtIndex(source,0,nil)!
        precondition(w==image.width && h==image.height)
        let ctx=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:w*4,space:colorSpace,
            bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.draw(image,in:CGRect(x:0,y:0,width:w,height:h))
        pixels=Array(UnsafeBufferPointer(start:ctx.data!.assumingMemoryBound(to:UInt8.self),count:w*h*4))
    }
    func visible(_ at:Int)->Bool {
        for channel in 0...2 where abs(Int(pixels[at+channel])-Int(pixels[channel]))>2 {return true}
        return false
    }
}

let layers=args.contains("--layers")
let filename=(masks ? "canvas-masks" : "pictures")+(layers ? "-layers" : "")
var result=[[String:Any]]()
let charts=masks ? ["nested","visible","moved"] : ["sweep","slice","tint"]
for chart in charts{
    let source=try Image(chart+"-unity"),output=try Image(chart+(layers ? "-layer" : "-simulator"))
    var regions=[[String:Any]]()
    let groups=masks ? [("West",0..<268),("Middle",268..<523),("East",523..<768)] :
        [("Border",0..<268),("Profile",268..<523),("Raw card",523..<768)]
    for (name,span) in groups{
        var pixels=0,coverage=0,deltas=[Int](),peak=(0,0,0)
        for y in 0..<(masks ? 336 : h) {
            for x in span {
                let base=(y*w+x)*4
                let a=source.visible(base),b=output.visible(base)
                if !a && !b {continue}
                pixels+=1
                if a != b {coverage+=1}
                for c in 0...2 {
                    let d=abs(Int(source.pixels[base+c])-Int(output.pixels[base+c]))
                    deltas.append(d)
                    if d>peak.0 {peak=(d,x,y)}
                }
            }
        }
        if masks && chart=="moved" && name=="Middle" {
            precondition(pixels==0,"The moved mask left a visible reader")
            continue
        }
        precondition(pixels>250)
        deltas.sort()
        let mean=Double(deltas.reduce(0,+))/Double(deltas.count)
        let p99=deltas[99*deltas.count/100]
        print(chart,name,pixels,coverage,String(format:"%.4f",mean),p99,peak)
        regions.append(["name":name,"pixels":pixels,"coverageDisagreements":coverage,
            "meanAbsoluteChannelError":mean,"p99":p99,"max":peak.0])
    }
    var row:[String:Any]=["name":chart,"unitySha256":source.hash,"simulatorSha256":output.hash,"regions":regions]
    if masks {
        // Font metrics differ. Verify the drawn interval of each label,
        // including viewport padding, rather than compare glyph outlines.
        var labels=[[String:Any]]()
        for (label,span) in [("Viewport",0..<384),("Badge",384..<768)]{
            func extent(_ image:Image)->[Int]{
                var left=w,right=0,count=0
                for y in 336..<h {
                    for x in span where image.visible((y*w+x)*4){
                        left=min(left,x);right=max(right,x);count+=1
                    }
                }
                return [left,right,count]
            }
            let a=extent(source),b=extent(output)
            print(chart,label,a,b)
            labels.append(["name":label,"unity":a,"simulator":b])
        }
        row["labels"]=labels
    }
    result.append(row)
}
if args.contains("--write") {
    let report:[String:Any]=["scale":255,"linearTransparency":layers,"unity":"Unity 6000.2, URP Mobile, linear color",
        "runner":"Lens Studio Simulator, offscreen PNG","width":w,"height":h,"charts":result]
    let data=try JSONSerialization.data(withJSONObject:report,options:[.sortedKeys,.withoutEscapingSlashes])
    try (data+Data([10])).write(to:URL(fileURLWithPath:"Validation/"+filename+".json"),options:.atomic)
}
