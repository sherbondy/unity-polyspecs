// Compare 3 × 3 RGB averages from matched Unity Mobile URP and virtual
// Lens Studio cameras. Each patch is sampled at its texture cell centers.
import Foundation
import CoreGraphics
import ImageIO
import CryptoKit

let args=CommandLine.arguments
let names=["Instance","Override","Transparent","Cutout","RG","AG","Derived","Mirrored","Occlusion","Emission","Gloss","Flat"]
let srgb=CGColorSpace(name:CGColorSpace.sRGB)!
func read(_ file:String)->[[[Int]]]{
    let source=CGImageSourceCreateWithURL(URL(fileURLWithPath:file) as CFURL,nil)!
    let image=CGImageSourceCreateImageAtIndex(source,0,nil)!
    let w=image.width,h=image.height
    precondition(w==768 && h==576)
    let ctx=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:w*4,space:srgb,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.draw(image,in:CGRect(x:0,y:0,width:w,height:h))
    let p=ctx.data!.assumingMemoryBound(to:UInt8.self)
    return (0..<12).map{ patch -> [[Int]] in
        var result=[[Int]]()
        let columns=[12,12,4,6,4,4,4,4,14,16,10,4][patch]
        for y in 0..<columns{
            for x in 0..<columns{
                let cx=384.0+177.6*(Double(patch%4)-1.5)
                let cy=288.0+177.6*(Double(patch/4)-1)
                let u=Int(cx+164*((Double(x)+0.5)/Double(columns)-0.5))
                let v=Int(cy+164*((Double(y)+0.5)/Double(columns)-0.5))
                var value=[0,0,0]
                for j in -1...1{
                    for i in -1...1{
                        let a=((v+j)*w+u+i)*4
                        for k in 0...2{value[k]+=Int(p[a+k])}
                    }
                }
                result.append(value.map{($0+4)/9})
            }
        }
        return result
    }
}

let fixtures="Validation/Fixtures/lit/"
let layers=args.contains("--layers")
var rows=[[String:Any]]()
for label in ["directional","point","spot"]{
    let ref=fixtures+label+"-unity.png"
    let lens=fixtures+label+(layers ? "-layer.png" : "-simulator.png")
    func digest(_ path:String)throws->String{
        let data=try Data(contentsOf:URL(fileURLWithPath:path))
        return SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
    }
    let a=read(ref),b=read(lens)
    var deltas=[Int]()
    var patches=[[String:Any]]()
    for i in 0..<12{
        let delta=zip(a[i],b[i]).flatMap{l,r in zip(l,r).map{abs($0-$1)}}
        let mean=Double(delta.reduce(0,+))/Double(delta.count)
        deltas+=delta
        patches.append(["name":names[i],"samples":a[i].count,"mean":mean,"max":delta.max()!,"unity":a[i],"simulator":b[i]])
        if args.contains("--verbose"){print(label,names[i],a[i].count,String(format:"%.2f",mean),delta.max()!,a[i].first!,b[i].first!)}
    }
    let mean=Double(deltas.reduce(0,+))/Double(deltas.count)
    print(label,deltas.count,mean,deltas.max()!)
    rows.append(["light":label,"unitySha256":try digest(ref),"simulatorSha256":try digest(lens),"patches":patches,"samples":deltas.count/3,"channels":deltas.count,"meanAbsoluteChannelError":mean,"maxChannelError":deltas.max()!])
}
let result:[String:Any]=["linearTransparency":layers,"scale":255,"unity":"Unity 6000.2, URP Mobile, linear color","runner":"Lens Studio Simulator, offscreen PNG","charts":rows]
if args.contains("--write"){
    let data=try JSONSerialization.data(withJSONObject:result,options:[.sortedKeys,.withoutEscapingSlashes])
    try (data+Data([10])).write(to:URL(fileURLWithPath:layers ? "Validation/forward-layers.json" : "Validation/forward.json"),options:.atomic)
}
