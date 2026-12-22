using System.Linq;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;
using Coverage=PolySpecs.Editor.SceneCompiler.FontCoverage;

namespace PolySpecs.Checks.Editor
{
    public sealed class FontCoverageChecks
    {
        static JArray Labels(string text)=>new JArray(new JObject{
            {"name","Heading"},{"scripts",new JArray(new JObject{
                {"fields",new JObject{{"m_fontAsset",new JObject{{"$asset",0}}},{"m_text",text},{"m_isRichText",1}}}
            })}
        });

        [Test]
        public void ScalarsIncludeBothEscapedAndLiteralLabels()
        {
            const string input="<link=\"日本語\">Ω\\u03A9😊\\U0001F60A</link>\u200D\uFE0F\\U00110000";
            CollectionAssert.AreEqual(new uint[]{0x3a9,0x3a9,0x1f60a,0x1f60a},Coverage.CodePoints(input,true));
            Assert.AreEqual(7,Coverage.CodePoints(input,false).Count());
            Assert.IsEmpty(Coverage.CodePoints("ASCII\\uZZZX\ud800\\UFFFFFFFF",true));
        }

        [Test]
        public void AtlasAndSpriteTablesBothCountWithoutMatchingByName()
        {
            var art=JArray.Parse("[{'fields':{'m_CharacterTable':[{'m_Unicode':937}],"+
                "'m_SpriteCharacterTable':[{'m_Unicode':128522}]}}]");
            var report=new BuildReport();
            new Coverage(Labels("Ω😊Ω"),art).Report(report);
            Assert.IsEmpty(report.issues);
            new Coverage(Labels("Ω😊🌍\\U0001F30D"),art).Report(report);
            var issue=report.issues.Single();
            Assert.AreEqual("Heading",issue.path);
            Assert.AreEqual("PS483",issue.code);
            Assert.AreEqual("warning",issue.severity);
            Assert.AreEqual(2,issue.message.Split(new[]{"U+1F30D"},System.StringSplitOptions.None).Length);
            StringAssert.DoesNotContain("U+03A9",issue.message);
        }

        [Test]
        public void ImportedFaceIsCheckedWithUnityFontEngine()
        {
            // The starter includes Searcher through URP. Validate its package
            // path even when the project also imports TMP Essentials.
            var imported=SceneCompiler.FallbackFont("Assets/TextMesh Pro/Fonts/LiberationSans.ttf");
            var packaged=SceneCompiler.FallbackFont("Packages/com.unity.searcher/Editor/Resources/FlatSkin/Font/Roboto-Regular.ttf");
            if(!imported&&!packaged)Assert.Ignore("Install Searcher or import TMP Essentials for the font fixture.");
            UnityEngine.TextCore.LowLevel.FontEngine.InitializeFontEngine();
            if(imported)CheckFace(imported,"Liberation Sans");
            if(packaged)CheckFace(packaged,"Roboto");
        }

        static void CheckFace(Font font,string family)
        {
            var report=new BuildReport();
            var missing=new Coverage(Labels("Ω😊"),null);
            var face=new JObject();
            SceneCompiler.CaptureFace(font,face,false,missing);
            Assert.AreEqual(family,(string)face["family"]);
            missing.Report(report);
            var issue=report.issues.Single();
            StringAssert.Contains("U+1F60A",issue.message);
            StringAssert.DoesNotContain("U+03A9",issue.message);
        }

        [Test]
        public void PortableFaceCoversMissingLabelsAndPreservesUnrelatedWarnings()
        {
            var gaps=new Coverage(Labels("😊\\U0001F64C漢"),null);
            Assert.AreEqual(3,gaps.Unresolved);
            var faces=new JArray(new JObject{{"font",0},{"file","polyspecs-notoemoji.ttf"}});
            Assert.IsFalse(SceneCompiler.AppendEmoji(faces,gaps,EmojiFallbackMode.Disabled));
            Assert.IsTrue(SceneCompiler.AppendEmoji(faces,gaps,EmojiFallbackMode.WhenMissing));
            Assert.AreEqual(2,faces.Count);
            Assert.AreEqual("PolySpecs-NotoEmoji-1.ttf",(string)faces.Last["file"]);
            Assert.AreEqual("Noto Emoji",(string)faces.Last["family"]);
            Assert.AreEqual(-1,(int)faces.Last["font"]);
            Assert.AreEqual(1,gaps.Unresolved);
            Assert.IsFalse(SceneCompiler.AppendEmoji(faces,gaps,EmojiFallbackMode.Always));
            var report=new BuildReport();
            gaps.Report(report);
            StringAssert.Contains("U+6F22",report.issues.Single().message);
        }

        [Test]
        public void PortableFaceCanBeKeptForDynamicTextAndSkipsUnsupportedOrAssignedCharacters()
        {
            var faces=new JArray();
            var empty=new Coverage(Labels("New game"),null);
            Assert.IsFalse(SceneCompiler.AppendEmoji(faces,empty,EmojiFallbackMode.WhenMissing));
            var missing=new Coverage(Labels("漢"),null);
            Assert.IsFalse(SceneCompiler.AppendEmoji(faces,missing,EmojiFallbackMode.WhenMissing));
            var assets=JArray.Parse("[{'fields':{'m_CharacterTable':[{'m_Unicode':128522}]}}]");
            Assert.IsFalse(SceneCompiler.AppendEmoji(faces,new Coverage(Labels("😊"),assets),EmojiFallbackMode.WhenMissing));
            Assert.IsEmpty(faces);
            Assert.IsTrue(SceneCompiler.AppendEmoji(faces,empty,EmojiFallbackMode.Always));
            var style=JArray.Parse("[{'fields':{'m_UseOSFontFallbacks':0}}]");
            Assert.IsFalse(new Coverage(Labels("😊"),style).AllowsFallback);
        }

        [Test]
        public void ImportedFallbackRejectsSystemPathsAndTraversal()
        {
            foreach(string name in new[]{"/System/Library/Fonts/Test.ttf","../font.ttf","Assets/../Test.ttf",
                "Assets/Test.png","Packages/./Font.otf","Fonts/test.ttf","Assets\\Fonts\\text.ttf","",null})
                Assert.IsFalse(SceneCompiler.FallbackFont(name));
        }
    }
}
