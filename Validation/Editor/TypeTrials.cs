// Unity 6.7 batch comparison. References stay in Builds, including font data.
// With TMP Essential Resources imported, run through unity script eval.
using System.Linq.Expressions;
using System.Globalization;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using TMPro;
using Newtonsoft.Json;

if(!Application.isBatchMode||Application.isPlaying||EditorUtility.scriptCompilationFailed||
    !Application.unityVersion.StartsWith("6000.7.",StringComparison.Ordinal))
    throw new Exception("Run with Unity 6.7 in a clean batch project.");
var save=Path.GetFullPath(Path.Combine("Builds","TextLayout-"+Guid.NewGuid().ToString("N")));
Directory.CreateDirectory(save);
void Save(string name,object data)
{
    File.WriteAllText(Path.Combine(save,name+".json"),JsonConvert.SerializeObject(data));
}
var path="Assets/TextMesh Pro/Resources/Fonts & Materials/LiberationSans SDF.asset";
var font=AssetDatabase.LoadAssetAtPath<TMP_FontAsset>(path);
if(!font)throw new Exception("Import TMP Essential Resources first.");
var f=BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Static|BindingFlags.Instance|BindingFlags.DeclaredOnly;
Type T(string type)=>typeof(UnityEngine.TextCore.Text.TextSettings).Assembly.GetType("UnityEngine.TextCore.Text."+type,true);
var generation=T("TextGenerationInfo");
var editing=T("TextEditingService");
var selection=T("TextSelectionService");

void Measure(string suite)
{
    var root=EditorSceneManager.NewPreviewScene();
    try{
        var go=new GameObject("Probe",typeof(RectTransform));
        SceneManager.MoveGameObjectToScene(go,root);
        go.AddComponent<Canvas>();
        var label=new GameObject("Glyphs",typeof(RectTransform));
        SceneManager.MoveGameObjectToScene(label,root);
        label.transform.SetParent(go.transform,false);
        var ui=label.AddComponent<TextMeshProUGUI>();
        ui.font=font;
        ui.enableAdvancedText=true;
        ui.fontSize=32;
        ui.rectTransform.sizeDelta=new Vector2(300,240);
        ui.alignment=TextAlignmentOptions.TopLeft;
        ui.richText=true;
        IntPtr Render(string s){
            ui.text=s;
            ui.ForceMeshUpdate(true,true);
            var h=(IntPtr)typeof(TMP_Text).GetField("m_TextGenerationInfo",f).GetValue(ui);
            if(h==IntPtr.Zero)throw new Exception("No native text generation handle");
            return h;
        }
        object Call(Type t,string method,params object[] args){
            var fn=t.GetMethods(f).Single(a=>a.Name==method&&a.GetParameters().Length==args.Length);
            return fn.Invoke(null,args);
        }
        object[] Fields(object a)=>a.GetType().GetFields(f).Where(x=>!x.IsStatic).Select(x=>x.GetValue(a)).ToArray();
        float[] XY(Vector2 a)=>new[]{a.x,a.y};
        object Capture(string text){
            var h=Render(text);
            var ti=ui.textInfo;
            int N(string what)=>(int)Call(generation,"Get"+what+"Count",h);
            int count=N("Glyph"),n=N("Line"),len=(int)Call(generation,"GetParsedTextLength",h);
            object[] wordsArgs={h,null};
            int wn=(int)Call(generation,"GetWords",wordsArgs);
            var ws=wordsArgs[1] as RangeInt[]??Array.Empty<RangeInt>();
            var info=Fields(Call(generation,"GetTextInfo",h)).Skip(1).ToArray();
            // TextCore 6.7 has no valid line for a logical index beyond
            // the ellipsis. Do not ask its native selection service to
            // dereference clipped elements. Verify the glyph data below.
            var clipped=(bool)info[3]||ui.isTextTruncated;
            var anchor=ui.rectTransform.rect;
            float Round(float v)=>Mathf.Round(v*4096)/4096f;
            return new{text,parsed=Call(generation,"GetParsedText",h),count,n,len,info,editable=Call(editing,"GetText",h),
                lines=Enumerable.Range(0,n).Select(i=>new[]{"StartIndex","Height","Ascender","BaselineY","Width","XOrigin"}.Select(s=>Call(generation,"GetLine"+s,h,i)).ToArray()).ToArray(),
                glyphs=Enumerable.Range(0,count).Select(i=>Fields(Call(generation,"GetGlyphRenderInfo",h,i))).ToArray(),
                carets=Enumerable.Range(0,clipped?0:len+1).Select(i=>XY((Vector2)Call(selection,"GetCursorPositionFromLogicalIndex",h,i))).ToArray(),
                sizes=Enumerable.Range(0,clipped?0:len).Select(i=>Call(selection,"GetCharacterHeightFromIndex",h,i)).ToArray(),
                rects=clipped?Array.Empty<float[]>():((Rect[])Call(selection,"GetHighlightRectangles",h,0,len)??Array.Empty<Rect>()).Select(r=>new[]{r.x,r.y,r.width,r.height}).ToArray(),
                words=ws.Take(wn).Select(w=>new[]{w.start,w.length}).ToArray(),
                chars=ti.characterInfo.Take(ti.characterCount).Select(ch=>new object[]{(int)ch.character,ch.isVisible,ch.lineNumber,
                    Round(ch.bottomLeft.x-anchor.xMin),Round(anchor.yMax-ch.bottomLeft.y),
                    Round(ch.topRight.x-anchor.xMin),Round(anchor.yMax-ch.topRight.y),ch.color.a}).ToArray(),
                shape=ti.lineInfo.Take(ti.lineCount).Select(l=>new[]{l.lineHeight,l.ascender,l.baseline,l.descender}).ToArray()};
        }
        if(suite=="quads"){
            Func<object,Array> Access(string owner,string getter){
                var t=T(owner);
                var input=Expression.Parameter(typeof(object));
                var value=Expression.Call(Expression.Convert(input,t),t.GetMethod("get_"+getter,f));
                var method=value.Type.GetMethod("ToArray",f);
                return Expression.Lambda<Func<object,Array>>(Expression.Convert(Expression.Call(value,method),typeof(Array)),input).Compile();
            }
            var meshes=Access("NativeTextInfo","meshInfos");
            var elements=Access("ATGMeshInfo","textElementInfos");
            object Prop(object a,string key)=>a.GetType().GetField(key,f).GetValue(a);
            object Coord(object e,string key){
                var vertex=Prop(e,key);
                var pos=(Vector3)Prop(vertex,"position");
                var scale=(Vector2)Prop(vertex,"uv2");
                var color=(Color32)Prop(vertex,"color");
                return new object[]{pos.x,pos.y,scale.x,scale.y,color.r,color.g,color.b,color.a};
            }
            var data=new List<object>();
            foreach(var s in new[]{"clip","<mark=#00ff00>clip</mark>","<u>clip</u>","<s>clip</s>","A\tb","\n\n","<i>itale</i>","<color=red>clip</color>","<size=20>a</size>B","<b>C</b>","<sup>3</sup>","<mark>Hi</mark> x<mark>1</mark>","W<i>A</i>"}){
                var h=Render(s);var native=Call(generation,"GetTextInfo",h);
                var list=meshes(native).Cast<object>().Select(m=>elements(m).Cast<object>().Select(e=>new[]{Prop(e,"glyphID"),Coord(e,"bottomLeft"),Coord(e,"topRight")}).ToArray()).ToArray();
                data.Add(new{s,list});
            }
            Save("native-quads",data);
            return;
        }
        if(suite=="edits"||suite=="interaction"){
            Func<IntPtr,string,TOut> SpanCall<TOut>(string method){
                var target=editing.GetMethod(method,f);
                var a=Expression.Parameter(typeof(IntPtr));
                var b=Expression.Parameter(typeof(string));
                var span=Expression.Call(typeof(MemoryExtensions).GetMethod("AsSpan",new[]{typeof(string)}),b);
                return Expression.Lambda<Func<IntPtr,string,TOut>>(Expression.Call(target,a,span),a,b).Compile();
            }
            var set=SpanCall<bool>("SetText");
            var replace=SpanCall<int>("ReplaceSelection");
            object State(IntPtr h){
                object[] argv={h,null};
                Call(editing,"GetState",argv);
                return Fields(argv[1]);
            }
            if(suite=="interaction"){
                var sampleType=T("TextEditingStateData");
                var startState=Activator.CreateInstance(sampleType);
                foreach(var field in new[]{"cursorIndexSavedState","iAltCursorPos"})sampleType.GetField(field,f).SetValue(startState,-1);
                var cases=new List<object>();
                foreach(var text in new[]{"one two!\nAZ\nhere","a   b, cd.   ","Hi\n\nBye\n","a\u0300b O\u2019Neil"}){
                    var h=Render(text);
                    var rows=new List<object>();
                    int n=text.Length;
                    foreach(var pos in new[]{0,1,Math.Min(n-1,5),n}.Distinct()){
                        foreach(var anchor in new[]{0,pos,n}.Distinct()){
                            foreach(var alt in new[]{-1,0,1,3,n-1,n}.Distinct()){
                                var data=new List<object>();
                                void Reset(){
                                    Call(editing,"SetState",h,startState);
                                    set(h,text);
                                    Call(selection,"SetCursorIndex",h,pos);
                                    Call(selection,"SetSelectIndex",h,anchor);
                                    Call(selection,"SetIAltCursorPos",h,alt);
                                }
                                void E(string name,params object[] args){
                                    var result=Call(editing,name,new object[]{h}.Concat(args).ToArray());
                                    data.Add(new object[]{name,result,State(h),Call(editing,"GetText",h)});
                                }
                                void Q(string name,params object[] args){
                                    var result=Call(selection,name,new object[]{h}.Concat(args).ToArray());
                                    data.Add(new object[]{name,result,State(h)});
                                }
                                Reset();
                                if(alt>=0)E("MoveSelectionToAltCursor");
                                Reset();
                                Q("SetRevealCursor",true);Q("SetRevealCursor",true);
                                Q("SetHasHorizontalCursorPos",true);Q("SetDblClickSnap",1);
                                Q("MouseDragSelectsWholeWords",true);Q("ClearCursorPos");
                                E("EnableCursorPreviewState",2);E("EnableCursorPreviewState",3);E("RestoreCursorState");
                                E("RestoreCursorState");E("OnBlur");
                                Reset();Q("SelectCurrentWord");Q("MouseDragSelectsWholeWords",true);Q("MouseDragSelectsWholeWords",false);
                                rows.Add(new{pos,anchor,alt,data});
                            }
                        }
                    }
                    cases.Add(new{text,rows});
                }
                Save("interaction",cases);
                var dragCases=new List<object>();
                foreach(var text in new[]{"New level!\nClick to play", "Hi\n\nBye\n", "1 23\t45"}){
                    var h=Render(text);
                    var rows=new List<object>();
                    void Reset(int i,int j){
                        Call(editing,"SetState",h,startState);
                        set(h,text);
                        Call(selection,"SetCursorIndex",h,i);
                        Call(selection,"SetSelectIndex",h,j);
                    }
                    foreach(var x in new[]{-10f,0f,13f,46f,100f,284f}){
                        foreach(var y in new[]{-20f,0f,27f,42f,80f,136f}){
                            var p=new Vector2(x,y);
                            int target=(int)Call(selection,"GetCursorLogicalIndexFromPosition",h,p);
                            foreach(var i in new[]{1,text.Length}){
                                int j=i==1?5:1;
                                var data=new List<object>();
                                void Q(string key,params object[] args){
                                    var result=Call(selection,key,new object[]{h}.Concat(args).ToArray());
                                    data.Add(new object[]{key,result,State(h)});
                                }
                                Reset(i,j);
                                Q("IsOverSelection",p);Q("MoveAltCursorToPosition",p);
                                Q("MoveCursorToPosition",p,false);
                                Reset(i,j);Q("MoveCursorToPosition",p,true);
                                Reset(i,j);Q("SelectToPosition",p);
                                foreach(int mode in new[]{0,1}){
                                    Reset(i,j);Q("SetDblClickSnap",mode);Q("MouseDragSelectsWholeWords",true);Q("SelectToPosition",p);
                                }
                                rows.Add(new{i,j,x,y,target,data});
                            }
                        }
                    }
                    dragCases.Add(new{text,rows});
                }
                Save("pointer",dragCases);
                return;
            }
            var actions=new[]{
                "MoveLeft","MoveRight","MoveWordLeft","MoveWordRight","MoveUp","MoveDown",
                "MoveGraphicalLineStart","MoveGraphicalLineEnd","MoveTextStart","MoveTextEnd","MovePageUp","MovePageDown",
                "SelectLeft","SelectRight","SelectWordLeft","SelectWordRight","SelectUp","SelectDown",
                "SelectGraphicalLineStart","SelectGraphicalLineEnd","SelectTextStart","SelectTextEnd","SelectPageUp","SelectPageDown",
                "SelectCurrentWord","SelectAll","SelectNone","Backspace","Delete","DeleteSelection","ReplaceSelection",
                "MoveLineStart","MoveLineEnd","MoveParagraphForward","MoveParagraphBackward","MoveToStartOfNextWord",
                "MoveToEndOfPreviousWord","SelectToStartOfNextWord","SelectToEndOfPreviousWord","SelectParagraphForward",
                "SelectParagraphBackward","SelectCurrentParagraph","SelectToNextParagraph","SelectToEndOfParagraph",
                "SelectToPreviousParagraph","SelectToStartOfParagraph","ExpandSelectGraphicalLineStart","ExpandSelectGraphicalLineEnd",
                "DeleteWordBack","DeleteWordForward","DeleteLineBack","OnBlur"
            };
            var queries=new[]{
                "PreviousCodePointIndex","NextCodePointIndex","GetStartOfNextWord","GetEndOfPreviousWord",
                "GetFirstCharacterIndexOnLine","GetLastCharacterIndexOnLine","GetLineNumber","GetGlyphIndex","GetValidPointIndex"
            };
            var stateType=T("TextEditingStateData");
            var original=Activator.CreateInstance(stateType);
            foreach(var field in new[]{"cursorIndexSavedState","iAltCursorPos"})stateType.GetField(field,f).SetValue(original,-1);
            var sets=new List<object>();
            var count=0;
            foreach(var text in new[]{"one two!\nAZ\nhere","a   b, cd.   ","a-b it's...5", "Hi\n\nBye\n","café A\u0301!","(ok)",
                "Red,  blue!","F-3.14 OK"," don't...","abcde \t fg  \n X  ","   ","a\n\n\nb","\na","Alpha\r\nBeta","Café déjà   vu","a\u0300b O\u2019Neil","12:05 $3.89","👋🐦 Aé","under_score!","id@example.com"}) {
                var h=Render(text);
                var n=text.Length;
                var rows=new List<object>();
                for(int i=0;i<=n;i++){
                    Call(editing,"SetState",h,original);
                    set(h,text);
                    object[] range={h,i,0,0};
                    Call(selection,"ComputeWordBounds",range);
                    var query=queries.Select(k=>Call(selection,k,h,i)).Concat(range.Skip(2)).ToArray();
                    foreach(var j in new[]{i,0,n}.Distinct()){
                        var data=new List<object>();
                        foreach(var op in actions){
                            Call(editing,"SetState",h,original);
                            set(h,text);
                            Call(selection,"SetCursorIndex",h,i);
                            Call(selection,"SetSelectIndex",h,j);
                            var edit=op.StartsWith("Delete",StringComparison.Ordinal)||op is "Backspace" or "ReplaceSelection" or "OnBlur";
                            var flag=op=="ReplaceSelection"?replace(h,"good"):op.Contains("Page")?
                                (int)Call(selection,op,h,45f):(int)Call(edit?editing:selection,op,h);
                            var a=(object[])State(h);
                            data.Add(new object[]{flag,a[0],a[1],a[8],a[9],a[10],
                                edit?((string)Call(editing,"GetText",h)).Select(c=>(int)c).ToArray():null});
                            count++;
                        }
                        rows.Add(new{i,j,query,data});
                    }
                }
                sets.Add(new{text,rows});
            }
            Save("text-moves",new{actions,queries,sets,count});
            return;
        }
        if(suite=="styles"){
            var rows=new List<object>();var options=new List<object>();
            object Settings(){
                var gen=typeof(TMP_Text).Assembly.GetType("TMPro.TMP_AdvancedTextGenerator");
                var cfg=gen.GetField("m_NativeSettings",f).GetValue(gen.GetField("s_Generator",f).GetValue(null));
                return cfg.GetType().GetFields(f).Where(p=>!p.IsStatic&&p.FieldType!=typeof(IntPtr)&&p.FieldType!=typeof(Color32)).ToDictionary(p=>p.Name,p=>p.GetValue(cfg));
            }
            void Add(params string[] values){
                foreach(var v in values){
                    rows.Add(Capture(v));
                    options.Add(Settings());
                }
            }
            Add("Hello","<b>A</b>","<i>A</i>","<b><i>Be</i></b>","<u>AAA</u>","<size=20>HI</size>!","<color=#0000ff>Blue</color>","<s>Old</s>","<uppercase>Xasdf</uppercase>","<smallcaps>Here</smallcaps>",
                "<sup>2</sup>3","<sub>2</sub>3","<space=18px>5","<mark=#00ff00>clip</mark>","<nobr>a b c</nobr>","<noparse><b></noparse>","<link=\"foo\">label</link>","<align=right>Test</align>","<sprite=11>","AV\ncafe","AV\\n1");
            ui.characterSpacing=4;ui.wordSpacing=2;ui.lineSpacing=5;ui.paragraphSpacing=1;
            Add("abc 12\nXY");
            ui.characterSpacing=ui.wordSpacing=ui.lineSpacing=ui.paragraphSpacing=0;
            ui.rectTransform.sizeDelta=new Vector2(96,80);
            foreach(var mode in new[]{TextOverflowModes.Overflow,TextOverflowModes.Ellipsis}){
                ui.overflowMode=mode;ui.textWrappingMode=TextWrappingModes.NoWrap;
                Add("Hello, there!","One two three");ui.textWrappingMode=TextWrappingModes.Normal;Add("Hello, there!","One two three");
            }
            ui.overflowMode=TextOverflowModes.Overflow;
            ui.enableAutoSizing=true;ui.fontSizeMin=12;ui.fontSizeMax=46;
            Add("Hi","Hello, there!");
            ui.enableAutoSizing=false;ui.fontSize=32;
            ui.maxVisibleCharacters=3;Add("Hey a");ui.maxVisibleCharacters=99999;
            ui.maxVisibleWords=1;Add("X y");ui.maxVisibleWords=99999;
            ui.isRightToLeftText=true;Add("ABC","a b","AV 12");
            Save("styles",new{rows,options});
            return;
        }
        var lines=new List<object>();
        foreach(var s in new[]{"A V\nxy","AV","AVATAR","A","  a     b","a\nb","a \nb  c\tz","Wim 0123","<b>bold</b> <i>italic</i> <color=red>B</color>","a\r\nb\n","\n\n","café","fi ffi","<size=150%>A</size>V","<link=\"hello\">Test</link>","foo-bar, it's me!","a b c d e f","(q)","<br>X"})lines.Add(Capture(s));
        var more=new List<object>();
        foreach(var size in new[]{12f,18f,24f,32f,48f,56f,86f,112f}){
            ui.fontSize=size;
            ui.rectTransform.sizeDelta=new Vector2(110,240);
            foreach(var a in new[]{TextAlignmentOptions.TopLeft,TextAlignmentOptions.Center,TextAlignmentOptions.BottomRight}){
                ui.alignment=a;
                more.Add(new{size,a,items=new[]{"A V","Hello, there!","AV\nZ","Xx Xx Xx Xx."}.Select(Capture).ToArray()});
            }
        }
        var metrics=font.faceInfo;
        var face=typeof(UnityEngine.TextCore.FaceInfo).GetFields(f)
            .Where(field=>!field.IsStatic&&field.FieldType.IsPrimitive)
            .ToDictionary(field=>field.Name,field=>field.GetValue(metrics));
        object Read(string name)=>typeof(TMP_FontAsset).GetField(name,f).GetValue(font);
        var settings=new object[]{(int)font.atlasRenderMode,Read("italicStyle"),Read("boldStyle"),
            Mathf.RoundToInt(64*(float)Read("boldSpacing")),Read("tabSize"),
            Mathf.RoundToInt(64*(float)Read("normalSpacingOffset"))};
        var table=font.glyphTable.Select(g=>new[]{g.index,g.metrics.width,g.metrics.height,g.metrics.horizontalBearingX,g.metrics.horizontalBearingY,g.metrics.horizontalAdvance,g.scale}).ToArray();
        var characters=font.characterTable.Select(c=>new[]{c.unicode,c.glyphIndex}).ToArray();
        Save("text-lines",new{face,settings,table,characters,lines,more});
    }finally{
        EditorSceneManager.ClosePreviewScene(root);
    }
}
foreach(var name in new[]{"lines","styles","quads","edits","interaction"})Measure(name);
var categories=new List<int>();
int previous=-1;
for(int c=0;c<0x110000;c++){
    int cat=(int)(c<65536?char.GetUnicodeCategory((char)c):CharUnicodeInfo.GetUnicodeCategory(char.ConvertFromUtf32(c),0));
    if(cat!=previous)categories.Add(c*32+cat);
    previous=cat;
}
Save("categories",categories);
Save("version",new{unity=Application.unityVersion});
File.WriteAllText("Builds/latest-text-layout.txt",save);
return new{save};
