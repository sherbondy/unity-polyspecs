using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class PaletteProbe : MonoBehaviour
    {
        public List<string> text;
        public List<float> values;
        public List<int> checks;

        void Read(Color c)
        {
            values.Add(c.r);values.Add(c.g);values.Add(c.b);values.Add(c.a);
        }

        public void Start()
        {
            text=new List<string>();values=new List<float>();checks=new List<int>();
            var palette=new Color[]{
                Color.aliceBlue, Color.antiqueWhite, Color.aquamarine, Color.azure, Color.beige,
                Color.bisque, Color.black, Color.blanchedAlmond, Color.blue, Color.blueViolet,
                Color.brown, Color.burlywood, Color.cadetBlue, Color.chartreuse, Color.chocolate,
                Color.clear, Color.coral, Color.cornflowerBlue, Color.cornsilk, Color.crimson,
                Color.cyan, Color.darkBlue, Color.darkCyan, Color.darkGoldenRod, Color.darkGray,
                Color.darkGreen, Color.darkKhaki, Color.darkMagenta, Color.darkOliveGreen, Color.darkOrange,
                Color.darkOrchid, Color.darkRed, Color.darkSalmon, Color.darkSeaGreen, Color.darkSlateBlue,
                Color.darkSlateGray, Color.darkTurquoise, Color.darkViolet, Color.deepPink, Color.deepSkyBlue,
                Color.dimGray, Color.dodgerBlue, Color.firebrick, Color.floralWhite, Color.forestGreen,
                Color.gainsboro, Color.ghostWhite, Color.gold, Color.goldenRod, Color.gray,
                Color.gray1, Color.gray2, Color.gray3, Color.gray4, Color.gray5,
                Color.gray6, Color.gray7, Color.gray8, Color.gray9, Color.green,
                Color.greenYellow, Color.grey, Color.honeydew, Color.hotPink, Color.indianRed,
                Color.indigo, Color.ivory, Color.khaki, Color.lavender, Color.lavenderBlush,
                Color.lawnGreen, Color.lemonChiffon, Color.lightBlue, Color.lightCoral, Color.lightCyan,
                Color.lightGoldenRod, Color.lightGoldenRodYellow, Color.lightGray, Color.lightGreen, Color.lightPink,
                Color.lightSalmon, Color.lightSeaGreen, Color.lightSkyBlue, Color.lightSlateBlue, Color.lightSlateGray,
                Color.lightSteelBlue, Color.lightYellow, Color.limeGreen, Color.linen, Color.magenta,
                Color.maroon, Color.mediumAquamarine, Color.mediumBlue, Color.mediumOrchid, Color.mediumPurple,
                Color.mediumSeaGreen, Color.mediumSlateBlue, Color.mediumSpringGreen, Color.mediumTurquoise, Color.mediumVioletRed,
                Color.midnightBlue, Color.mintCream, Color.mistyRose, Color.moccasin, Color.navajoWhite,
                Color.navyBlue, Color.oldLace, Color.olive, Color.oliveDrab, Color.orange,
                Color.orangeRed, Color.orchid, Color.paleGoldenRod, Color.paleGreen, Color.paleTurquoise,
                Color.paleVioletRed, Color.papayaWhip, Color.peachPuff, Color.peru, Color.pink,
                Color.plum, Color.powderBlue, Color.purple, Color.rebeccaPurple, Color.red,
                Color.rosyBrown, Color.royalBlue, Color.saddleBrown, Color.salmon, Color.sandyBrown,
                Color.seaGreen, Color.seashell, Color.sienna, Color.silver, Color.skyBlue,
                Color.slateBlue, Color.slateGray, Color.snow, Color.softBlue, Color.softGreen,
                Color.softRed, Color.softYellow, Color.springGreen, Color.steelBlue, Color.tan,
                Color.teal, Color.thistle, Color.tomato, Color.turquoise, Color.violet,
                Color.violetRed, Color.wheat, Color.white, Color.whiteSmoke, Color.yellow,
                Color.yellowGreen, Color.yellowNice,
            };
            foreach(var c in palette){
                text.Add(ColorUtility.ToHtmlStringRGBA(c));
                Read(c);
            }
            foreach(var css in new[]{"Red","green","navy"," lime ", "grey","gray","silver","transparent",
                "ALICEBLUE","#01F","#1234","#e1d021","#00ff00AA","1234","#12345","#ggg","",null}){
                checks.Add(ColorUtility.TryParseHtmlString(css,out Color c)?1:0);
                text.Add(ColorUtility.ToHtmlStringRGBA(c));
            }
            foreach(var c in new[]{Color.white,Color.black,Color.gray,Color.dodgerBlue,Color.yellow,Color.clear,
                Color.limeGreen,new Color(.75f,-.1f,2.5f,.25f)}){
                values.Add(c.maxColorComponent);values.Add(c.grayscale);
                Read(c.linear);Read(c.gamma);
                Color.RGBToHSV(c,out float h,out float s,out float v);
                values.Add(h);values.Add(s);values.Add(v);
                Read(Color.HSVToRGB(h,s,v));Read(Color.HSVToRGB(h,s,v,false));
                Vector4 vec=c;
                Color clone=vec;
                checks.Add(clone.Equals(c)?1:0);
                clone[2]=.5f;
                values.Add(clone[2]);
                Color32 bytes=c;
                checks.Add(bytes.GetHashCode());
                checks.Add(c.GetHashCode());
                checks.Add(bytes.Equals(bytes)?1:0);
                bytes[0]=129;
                values.Add(bytes[0]);
                text.Add(ColorUtility.ToHtmlStringRGB(bytes));
            }
            foreach(var f in new[]{-.1f,0f,.005f,.05f,.5f,1.1f,2f}){
                values.Add(Mathf.GammaToLinearSpace(f));
                values.Add(Mathf.LinearToGammaSpace(f));
                values.Add(Mathf.Gamma(f,1.5f,1.2f));
            }
            foreach(var n in new[]{-1,0,1,2,3,5,6,12,15,513,4096,2147483647}){
                checks.Add(Mathf.IsPowerOfTwo(n)?1:0);
                checks.Add(Mathf.NextPowerOfTwo(n));
                checks.Add(Mathf.ClosestPowerOfTwo(n));
            }
        }
    }
}
