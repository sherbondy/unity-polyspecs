using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UIE=UnityEngine.UIElements;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Only managed calls that change classes or access a sheet need the
        // dynamic cascade. Ordinary UXML panels use the measured layout.
        readonly List<(JObject node,UIE.StyleSheet[] sheets,string[] locks)> sheetNodes =
            new List<(JObject,UIE.StyleSheet[],string[])>();
        const BindingFlags StyleMembers=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
        internal static string[] InlineRules(UIE.VisualElement element)
        {
            // UXML inline declarations have higher priority than USS. The
            // public IStyle getter only exposes overrides written by a script.
            var style=element.style;
            var field=style.GetType().GetField("m_InlineRule",StyleMembers);
            if(field==null)return null;
            var rule=field.GetValue(style);
            if(rule==null)return Array.Empty<string>();
            var ids=rule.GetType().GetField("propertyIds",StyleMembers);
            IEnumerable<object> names;
            if(ids!=null){
                if(!(ids.GetValue(rule) is Array values))return Array.Empty<string>();
                names=values.Cast<object>();
            }else{
                // In Unity 6.7 the imported StyleRule owns the IDs. Only
                // include properties actually present on this UXML node.
                // Reading the computed style would also lock inherited values.
                var source=rule.GetType().GetField("rule",StyleMembers);
                var properties=source?.FieldType.GetField("m_Properties",StyleMembers);
                var id=properties?.FieldType.GetElementType()?.GetField("m_Id",StyleMembers);
                if(id==null||!id.FieldType.IsEnum)return null;
                var imported=source.GetValue(rule);
                if(imported==null||!(properties.GetValue(imported) is Array entries))return Array.Empty<string>();
                names=entries.Cast<object>().Where(entry=>entry!=null).Select(id.GetValue);
            }
            return names.Select(v=>v.ToString()).Where(s=>s.Length>0&&s!="Custom"&&s!="Unknown")
                .Select(s=>char.ToLowerInvariant(s[0])+s.Substring(1)).Distinct(StringComparer.Ordinal).ToArray();
        }

        void RecordStyles(UIE.VisualElement element,JObject node)
        {
            var attachments=element.styleSheets;
            var sheets=new List<UIE.StyleSheet>();
            for(int i=0;i<attachments.count;i++){
                var sheet=attachments[i];
                if(sheet&&AssetDatabase.GetAssetPath(sheet).EndsWith(".uss",StringComparison.OrdinalIgnoreCase))sheets.Add(sheet);
            }
            sheetNodes.Add((node,sheets.ToArray(),InlineRules(element)));
        }
        void FinishStyles(string path)
        {
            if(!scripts.ClearsPanelStyles)
                foreach(var (node,_,_) in sheetNodes)node.Remove("withoutInline");
            if(!scripts.UsesStyleSheets&&data["styleSheets"]==null)return;
            bool missing=false;
            foreach(var (node,sheets,locks) in sheetNodes){
                if(sheets.Length>0)node["sheets"]=new JArray(sheets.Select(s=>Reference(s,path+"/styleSheets")));
                if(locks==null)missing=true;
            }
            if(data["styleSheets"]==null&&!scripts.ReadsStyleSheets)return;
            data["styleSheets"]=true;
            foreach(var (node,_,locks) in sheetNodes)if(locks?.Length>0)node["inline"]=new JArray(locks);
            if(missing)report.Warn("PS195",path,"This Editor does not expose UXML inline declarations. Check the priority of runtime styles.");
        }

        static JObject PanelPropertyIds()
        {
            // Property IDs are Unity-version-specific. Use the installed
            // public style surface and include USS shorthands.
            var ids=new JObject();
            var names=typeof(UIE.IStyle).GetProperties(BindingFlags.Instance|BindingFlags.Public)
                .Select(p=>string.Concat(p.Name.Select(c=>char.IsUpper(c)?"-"+char.ToLowerInvariant(c):c.ToString())))
                .Select(k=>k.StartsWith("unity-",StringComparison.Ordinal)?"-"+k:k)
                .Concat(new[]{"grid-column","grid-row","all","gap","margin","padding","border-color","border-radius","border-width","flex",
                    "animation","animation-name","animation-play-state","transition","background-position","-unity-text-outline","-unity-font-style","-unity-text-overflow-position"});
            foreach(var name in names.Distinct().OrderBy(n=>n,StringComparer.Ordinal)){
                var property=new UIE.StylePropertyName(name);
                if(!UIE.StylePropertyName.IsNullOrEmpty(property))ids[name]=property.GetHashCode();
            }
            return ids;
        }

        // Read the imported dimensions and comma delimiters, keeping both
        // the serialized units and the order of the longhand lists.
        static bool TransitionProperty(string name,JToken[] tokens,JObject output)
        {
            var keys=new JArray();var times=new JArray();var delays=new JArray();var easing=new JArray();
            if(tokens.Length==0||tokens.Any(t=>t==null))return false;
            int begin=0;
            for(int end=0;end<=tokens.Length;end++){
                if(end<tokens.Length&&tokens[end].Type!=JTokenType.Null)continue;
                if(begin==end||name!="transition"&&end-begin!=1)return false;
                string key=null,curve=null;
                JObject first=null,second=null;
                for(int i=begin;i<end;i++){
                    var value=tokens[i];
                    if(value is JObject time&&time["time"]!=null){
                        if(first==null)first=time;
                        else if(second==null)second=time;
                        else return false;
                    }else if(value.Type==JTokenType.String){
                        string word=(string)value;
                        if(Enum.TryParse<UIE.EasingMode>(word.Replace("-",""),true,out var mode)&&Enum.IsDefined(typeof(UIE.EasingMode),mode)){
                            if(curve!=null)return false;
                            curve=mode.ToString();
                        }else if(key==null)key=word;
                        else return false;
                    }else return false;
                }
                if(name=="transition-property"&&key==null||name=="transition-timing-function"&&curve==null||
                    (name=="transition-duration"||name=="transition-delay")&&first==null)return false;
                keys.Add(key??"all");
                times.Add(first??new JObject{{"time",0},{"unit",0}});
                delays.Add((name=="transition-delay"?first:second)??new JObject{{"time",0},{"unit",0}});
                easing.Add(curve??"Ease");
                begin=end+1;
            }
            if(name=="transition"||name=="transition-property")output["transitionProperty"]=keys;
            if(name=="transition"||name=="transition-duration")output["transitionDuration"]=times;
            if(name=="transition"||name=="transition-delay")output["transitionDelay"]=delays;
            if(name=="transition"||name=="transition-timing-function")output["transitionTimingFunction"]=easing;
            return name is "transition" or "transition-property" or "transition-duration" or
                "transition-delay" or "transition-timing-function";
        }

        static string SheetKey(string name)
        {
            var words=name.TrimStart('-').Split('-');
            return words[0]+string.Concat(words.Skip(1).Where(x=>x.Length>0).Select(x=>char.ToUpperInvariant(x[0])+x.Substring(1)));
        }
        static bool StyleProperty(string name,string[] words,JToken[] values,JObject output)
        {
            if(values.Length==0||values.Any(v=>v==null))return false;
            string key=SheetKey(name);
            JToken a=values[0];
            bool Number(JToken n)=>n.Type==JTokenType.Float||n.Type==JTokenType.Integer;
            if(key=="borderWidth"||key=="borderColor"||key=="borderRadius"){
                if(values.Length>4)return false;
                var sides=key=="borderRadius"?new[]{"TopLeft","TopRight","BottomRight","BottomLeft"}:new[]{"Top","Right","Bottom","Left"};
                var declared=new JObject();
                for(int index=0;index<4;index++){
                    int slot=index>=values.Length?(index==3&&values.Length>1?1:0):index;
                    string end=key.Substring(6);
                    string property="border-"+System.Text.RegularExpressions.Regex.Replace(sides[index],"(?<=[a-z])([A-Z])","-$1").ToLowerInvariant()+"-"+end.ToLowerInvariant();
                    if(!StyleProperty(property,new[]{words[slot]},new[]{values[slot]},declared))return false;
                }
                foreach(var item in declared)output[item.Key]=item.Value;
                return true;
            }
            if(key=="gap"){
                if(values.Length>2||values.Any(v=>!Number(v)&&!(v is JObject)))return false;
                output["rowGap"]=a;
                output["columnGap"]=values.Length==1?a:values[1];
                return true;
            }
            if(key=="margin"||key=="padding"){
                if(values.Length>4||values.Any(n=>!Number(n)&&!(n is JObject)))return false;
                output[key+"Top"]=a;output[key+"Right"]=values.Length>1?values[1]:a;
                output[key+"Bottom"]=values.Length>2?values[2]:a;
                output[key+"Left"]=values.Length>3?values[3]:output[key+"Right"];
                return true;
            }
            if(key=="scale"&&values.Length<=3&&values.All(Number)){
                output[key]=new JArray(a,values.Length>1?values[1]:a,values.Length>2?values[2]:new JValue(1));
                return true;
            }
            if(key=="translate"&&values.Length<=2&&values.All(n=>Number(n)||n is JObject)){
                output[key]=new JObject{{"x",a},{"y",values.Length>1?values[1]:new JValue(0)},{"z",0}};
                return true;
            }
            if(values.Length!=1)return false;
            bool EnumValue<T>() where T:struct,Enum {
                if(words[0]==null||!Enum.TryParse<T>(words[0].Replace("-",""),true,out var item))return false;
                output[key]=Convert.ToInt32(item);return true;
            }
            switch(key){
                case "display":return EnumValue<UIE.DisplayStyle>();
                case "visibility":return EnumValue<UIE.Visibility>();
                case "position":return EnumValue<UIE.Position>();
                case "flexWrap":return EnumValue<UIE.Wrap>();
                case "flexDirection":return EnumValue<UIE.FlexDirection>();
                case "justifySelf":case "justifyItems":case "alignItems":case "alignSelf":case "alignContent":return EnumValue<UIE.Align>();
                case "justifyContent":return EnumValue<UIE.Justify>();
                case "unityTextAlign":return EnumValue<TextAnchor>();
                case "whiteSpace":return EnumValue<UIE.WhiteSpace>();
                case "cursor":
                    if(words[0]==null)return false;
                    output[key]=words[0];return true;
                case "overflow":
                    if(words[0]=="scroll"){output[key]=1;return true;}
                    return EnumValue<UIE.Overflow>();
                case "textOverflow":return EnumValue<UIE.TextOverflow>();
                case "unityEditorTextRenderingMode":return EnumValue<UIE.EditorTextRenderingMode>();
                case "unityTextOverflowPosition":return EnumValue<UIE.TextOverflowPosition>();
                case "unityOverflowClipBox":return EnumValue<UIE.OverflowClipBox>();
                case "unityBackgroundScaleMode":return EnumValue<ScaleMode>();
                case "unityTextGenerator":
                    if(words[0] is not ("standard" or "advanced"))return false;
                    output[key]=words[0]=="advanced"?1:0;return true;
                case "unitySliceTop":case "unitySliceBottom":case "unitySliceLeft":case "unitySliceRight":case "unitySliceScale":
                    if(!Number(a))return false;
                    output[key]=a;return true;
                case "unityFontStyle":key="unityFontStyleAndWeight";return EnumValue<FontStyle>();
                case "borderTopColor":case "borderRightColor":case "borderBottomColor":case "borderLeftColor":
                case "unityTextOutlineColor":case "backgroundColor":case "color":case "unityBackgroundImageTintColor":
                    if(a is JArray){output[key]=a;return true;}
                    if(words[0]=="transparent"){output[key]=V(Color.clear);return true;}
                    if(words[0]!=null&&ColorUtility.TryParseHtmlString(words[0],out var tint)){output[key]=V(tint);return true;}
                    return false;
                case "borderTopWidth":case "borderRightWidth":case "borderBottomWidth":case "borderLeftWidth":
                case "zIndex":case "letterSpacing":case "wordSpacing":case "unityParagraphSpacing":
                case "unityTextOutlineWidth":case "opacity":case "fontSize":case "flexGrow":case "flexShrink":case "rotate":
                    if(!Number(a))return false;
                    output[key]=a;return true;
                case "borderTopLeftRadius":case "borderTopRightRadius":case "borderBottomRightRadius":case "borderBottomLeftRadius":case "flexBasis":
                case "minWidth":case "minHeight":case "maxWidth":case "maxHeight":
                case "left":case "top":case "bottom":case "right":case "width":case "height":
                case "paddingLeft":case "paddingTop":case "paddingBottom":case "paddingRight":
                case "rowGap":case "columnGap":
                case "marginLeft":case "marginTop":case "marginBottom":case "marginRight":
                    if(!Number(a)&&!(a is JObject))return false;
                    output[key]=a;return true;
                default:return false;
            }
        }
        void CaptureStyleSheet(UIE.StyleSheet sheet,JObject fields,string path)
        {
            Toolkit();
            data["styleSheets"]=true;
            var result=new JArray();
            fields["rules"]=result;
            var warnings=new SortedSet<string>(StringComparer.Ordinal);
            // Read the imported selector tables. Parsing the .uss source
            // separately would lose Unity's import order and specificity.
            using var so=new SerializedObject(sheet);
            var rules=so.FindProperty("m_Rules");
            var selectors=so.FindProperty("m_ComplexSelectors");
            var floats=so.FindProperty("floats");
            var colors=so.FindProperty("colors");
            var dimensions=so.FindProperty("dimensions");
            var strings=so.FindProperty("strings");
            var imports=so.FindProperty("imports");
            if(rules==null||floats==null||colors==null||dimensions==null||strings==null)
                throw new NotSupportedException("The Editor uses a different imported StyleSheet schema.");
            const string limit="Split the runtime sheet into at most 2,048 rules and 4,096 selectors.";
            if(rules.arraySize>2048||selectors?.arraySize>4096)throw new NotSupportedException(limit);
            if(imports!=null&&imports.arraySize>0){
                var dependencies=new JArray();
                for(int j=0;j<imports.arraySize;j++){
                    var item=imports.GetArrayElementAtIndex(j);
                    var imported=item.FindPropertyRelative("styleSheet")?.objectReferenceValue as UIE.StyleSheet;
                    var queries=item.FindPropertyRelative("mediaQueries");
                    if(!imported||queries?.arraySize>0){warnings.Add("@import");continue;}
                    dependencies.Add(Reference(imported,path+"/import"));
                }
                if(dependencies.Count>0)fields["imports"]=dependencies;
            }
            static IEnumerable<SerializedProperty> Items(SerializedProperty values)
            {
                for(int i=0;i<values.arraySize;i++)yield return values.GetArrayElementAtIndex(i);
            }
            // Unity 6.7 stores selectors under each rule and serializes property
            // IDs instead of names. Resolve IDs with this Editor's own table.
            IEnumerable<(SerializedProperty item,int index)> Selectors()
            {
                if(selectors!=null){
                    foreach(var item in Items(selectors))
                        yield return (item,item.FindPropertyRelative("ruleIndex").intValue);
                    yield break;
                }
                int total=0;
                for(int index=0;index<rules.arraySize;index++){
                    var list=rules.GetArrayElementAtIndex(index).FindPropertyRelative("m_ComplexSelectors");
                    if(list==null)throw new NotSupportedException("Unknown imported StyleSheet selector layout.");
                    if(list.arraySize>4096-total)throw new NotSupportedException(limit);
                    total+=list.arraySize;
                    foreach(var item in Items(list))yield return (item,index);
                }
            }
            Dictionary<int,string> names=null;
            string PropertyName(SerializedProperty property)
            {
                var legacy=property.FindPropertyRelative("m_Name");
                if(legacy!=null)return legacy.stringValue;
                var id=property.FindPropertyRelative("m_Id");
                if(id==null)throw new NotSupportedException("Unknown imported style property layout.");
                var custom=property.FindPropertyRelative("m_CustomName")?.stringValue;
                if(!string.IsNullOrEmpty(custom))return custom;
                names??=PanelPropertyIds().Properties().GroupBy(p=>(int)p.Value)
                    .ToDictionary(g=>g.Key,g=>g.First().Name);
                if(names.TryGetValue(id.intValue,out var name))return name;
                int index=id.enumValueIndex;
                return index>=0&&index<id.enumNames.Length?id.enumNames[index]:"property "+id.intValue;
            }
            JToken Decode(SerializedProperty value)
            {
                int index=value.FindPropertyRelative("valueIndex").intValue;
                switch(value.FindPropertyRelative("m_ValueType").intValue){
                    case 11:return JValue.CreateNull();
                    case 1:return index==6?new JValue("none"):null;
                    case 2:return floats.GetArrayElementAtIndex(index).floatValue;
                    case 3:
                        var dimension=dimensions.GetArrayElementAtIndex(index);
                        var size=dimension.FindPropertyRelative("value").floatValue;
                        switch(dimension.FindPropertyRelative("unit").intValue){
                            case 0:case 1:case 5:return size;
                            case 2:return new JObject{{"unit",1},{"value",size}};
                            case 3:case 4:return new JObject{{"time",size},{"unit",dimension.FindPropertyRelative("unit").intValue-3}};
                            case 6:return size*.9f;
                            case 7:return size*Mathf.Rad2Deg;
                            case 8:return size*360;
                            default:return null;
                        }
                    case 4:return V(colors.GetArrayElementAtIndex(index).colorValue);
                    case 7:return strings.GetArrayElementAtIndex(index).stringValue;
                    default:return null;
                }
            }
            var references=so.FindProperty("assets");
            var scaled=so.FindProperty("scalableImages");
            var paths=so.FindProperty("resourcePaths");
            UnityEngine.Object StyleAsset(int kind,int index)
            {
                if(index<0)return null;
                if(kind==6)return references!=null&&index<references.arraySize?
                    references.GetArrayElementAtIndex(index).objectReferenceValue:null;
                if(kind==12){
                    if(scaled==null||index>=scaled.arraySize)return null;
                    var images=scaled.GetArrayElementAtIndex(index);
                    var standard=images.FindPropertyRelative("normalImage")?.objectReferenceValue;
                    return standard?standard:images.FindPropertyRelative("highResolutionImage")?.objectReferenceValue;
                }
                // Newer importers store a path and optional sub-asset name.
                // A resource reference in the older schema directly indexes strings.
                int sub=-1;
                if(paths!=null&&index<paths.arraySize){
                    var entry=paths.GetArrayElementAtIndex(index);
                    sub=entry.FindPropertyRelative("subAssetNameIndex")?.intValue??-1;
                    index=entry.FindPropertyRelative("pathIndex")?.intValue??index;
                }
                if(index<0||index>=strings.arraySize)return null;
                string resource=strings.GetArrayElementAtIndex(index).stringValue;
                if(string.IsNullOrEmpty(resource))return null;
                if(sub>=0&&sub<strings.arraySize){
                    string child=strings.GetArrayElementAtIndex(sub).stringValue;
                    if(!string.IsNullOrEmpty(child))return Resources.LoadAll(resource).FirstOrDefault(x=>x.name==child);
                }
                return Resources.Load(resource);
            }
            // Retain typed values for ICustomStyle and declarations using
            // var(). Substitution depends on matching selectors at runtime.
            JArray Tokens(SerializedProperty[] sequence,ref int offset,int end,int depth=0,int countLimit=int.MaxValue)
            {
                if(depth>32||end-offset>512)return null;
                var result=new JArray();
                while(offset<end&&result.Count<countLimit){
                    var entry=sequence[offset++];
                    int kind=entry.FindPropertyRelative("m_ValueType").intValue;
                    int index=entry.FindPropertyRelative("valueIndex").intValue;
                    switch(kind){
                        case 1:{
                            var words=new[]{"inherit","initial","auto","unset","true","false","none","cover","contain"};
                            if(index<0||index>=words.Length)return null;
                            result.Add(new JArray(kind,words[index]));break;
                        }
                        case 2:case 4:
                            result.Add(new JArray(kind,Decode(entry)));break;
                        case 3:{
                            var item=dimensions.GetArrayElementAtIndex(index);
                            result.Add(new JArray(kind,item.FindPropertyRelative("value").floatValue,
                                item.FindPropertyRelative("unit").intValue));break;
                        }
                        case 5:case 6:case 12:{
                            var asset=StyleAsset(kind,index);
                            if(!asset)return null;
                            if(asset is Font face)PanelTypeface(face);
                            var token=new JArray(6,Reference(asset,path+"/style asset"));
                            if(kind==12){
                                var high=scaled.GetArrayElementAtIndex(index).FindPropertyRelative("highResolutionImage")?.objectReferenceValue;
                                if(high&&high!=asset)token.Add(Reference(high,path+"/style asset @2x"));
                            }
                            result.Add(token);break;
                        }
                        case 7:case 9:{
                            string text=strings.GetArrayElementAtIndex(index).stringValue;
                            var row=new JArray(kind,text);
                            if(kind==7){
                                if(text=="transparent")row.Add(V(Color.clear));
                                else if(ColorUtility.TryParseHtmlString(text,out var color))row.Add(V(color));
                            }
                            result.Add(row);break;
                        }
                        case 10:{
                            // The function length counts direct children,
                            // including commas. A nested var() or minmax()
                            // consumes several handles but only one child.
                            if(index>=3&&index<=14||index>=16&&index<=19){
                                if(offset>=end)return null;
                                var handle=sequence[offset++];
                                if(handle.FindPropertyRelative("m_ValueType").intValue!=2)return null;
                                int length=(int)floats.GetArrayElementAtIndex(handle.FindPropertyRelative("valueIndex").intValue).floatValue;
                                if(length<=0||length>end-offset)return null;
                                var args=Tokens(sequence,ref offset,end,depth+1,length);
                                if(args==null||args.Count!=length)return null;
                                data[index>=17?"panelGrid":index>=4&&index<=14?"panelFilters":"panelSurfaces"]=true;
                                result.Add(new JArray(10,index,args));break;
                            }
                            if(index!=1||offset+1>=end)return null;
                            var argc=sequence[offset++];
                            var arg=sequence[offset++];
                            if(argc.FindPropertyRelative("m_ValueType").intValue!=2||
                                arg.FindPropertyRelative("m_ValueType").intValue!=8)return null;
                            float count=floats.GetArrayElementAtIndex(argc.FindPropertyRelative("valueIndex").intValue).floatValue;
                            var row=new JArray(8,strings.GetArrayElementAtIndex(arg.FindPropertyRelative("valueIndex").intValue).stringValue);
                            if(count>1){
                                if(offset>=end||sequence[offset++].FindPropertyRelative("m_ValueType").intValue!=11)return null;
                                var fallback=Tokens(sequence,ref offset,end,depth+1,(int)count-1);
                                if(fallback==null||fallback.Count==0)return null;
                                row.Add(fallback);
                            }else if(count!=1)return null;
                            result.Add(row);break;
                        }
                        case 11:result.Add(new JArray(11));break;
                        default:return null;
                    }
                }
                return result;
            }
            JArray Expression(string name,JArray operands)
            {
                var key=SheetKey(name);
                Type choices=key switch{
                    "display"=>typeof(UIE.DisplayStyle),"visibility"=>typeof(UIE.Visibility),"position"=>typeof(UIE.Position),
                    "flexDirection"=>typeof(UIE.FlexDirection),"flexWrap"=>typeof(UIE.Wrap),
                    "justifySelf" or "justifyItems" or "alignItems" or "alignSelf" or "alignContent"=>typeof(UIE.Align),
                    "overflow"=>typeof(UIE.Overflow),"textOverflow"=>typeof(UIE.TextOverflow),
                    "unityEditorTextRenderingMode"=>typeof(UIE.EditorTextRenderingMode),
                    "unityTextOverflowPosition"=>typeof(UIE.TextOverflowPosition),
                    "unityOverflowClipBox"=>typeof(UIE.OverflowClipBox),"unityBackgroundScaleMode"=>typeof(ScaleMode),
                    "whiteSpace"=>typeof(UIE.WhiteSpace),"justifyContent"=>typeof(UIE.Justify),"unityTextAlign"=>typeof(TextAnchor),"unityFontStyle"=>typeof(FontStyle),
                    "transition" or "transitionProperty" or "transitionDelay" or "transitionDuration" or
                        "transitionTimingFunction"=>typeof(UIE.EasingMode),
                    _=>null
                };
                if(choices==null&&key is not ("animation" or "animationName" or "animationNames" or "animationDelay" or
                    "animationPlayStates" or "animationPlayState" or "animationDuration" or "animationDirection" or
                    "animationIterationCount" or "unityAnimationClip" or "textShadow" or "unityTextOutline" or "unityTextOutlineWidth" or "unityTextOutlineColor" or
                    "color" or "backgroundColor" or "unityBackgroundImageTintColor" or
                    "gridRow" or "gridColumn" or "gridAutoFlow" or "gridAutoColumns" or "gridAutoRows" or
                    "gridTemplateColumns" or "gridTemplateRows" or "gridRowStart" or "gridRowEnd" or "gridColumnStart" or "gridColumnEnd" or
                    "boxShadow" or "unityCurvature" or "zIndex" or "unityFontDefinition" or "unityFont" or "letterSpacing" or "wordSpacing" or "unityParagraphSpacing" or
                    "filter" or "backdropFilter" or "aspectRatio" or "backgroundPosition" or "backgroundPositionX" or "backgroundPositionY" or
                    "backgroundSize" or "backgroundRepeat" or "unitySliceType" or
                    "cursor" or "unityMaterial" or "backgroundImage" or "flex" or "flexBasis" or "minWidth" or "minHeight" or "maxWidth" or "maxHeight" or
                    "unitySliceTop" or "unitySliceBottom" or "unitySliceLeft" or "unitySliceRight" or "unitySliceScale" or
                    "opacity" or "fontSize" or "flexGrow" or "flexShrink" or "rotate" or "translate" or "scale" or "transformOrigin" or
                    "borderWidth" or "borderRadius" or "borderColor" or "flexBasis" or
                    "borderTopWidth" or "borderRightWidth" or "borderBottomWidth" or "borderLeftWidth" or
                    "borderTopColor" or "borderRightColor" or "borderBottomColor" or "borderLeftColor" or
                    "borderTopLeftRadius" or "borderTopRightRadius" or "borderBottomRightRadius" or "borderBottomLeftRadius" or
                    "rowGap" or "columnGap" or "gap" or "margin" or "padding" or "left" or "top" or "right" or "bottom" or "width" or "height" or
                    "paddingLeft" or "paddingTop" or "paddingBottom" or "paddingRight" or
                    "marginLeft" or "marginRight" or "marginTop" or "marginBottom"))return null;
                if(key=="unityMaterial"){data["panelSurfaces"]=true;data["panelMaterials"]=true;}
                var row=new JArray(key=="unityFontStyle"?"unityFontStyleAndWeight":key,operands);
                if(choices!=null){
                    var map=new JObject();
                    foreach(string word in Enum.GetNames(choices)){
                        if(choices==typeof(UIE.EasingMode))map[word.ToLowerInvariant()]=word;
                        else map[word.ToLowerInvariant()]=Convert.ToInt32(Enum.Parse(choices,word));
                    }
                    row.Add(map);
                }
                return row;
            }
            var propertySets=new JArray();
            fields["declarations"]=propertySets;
            foreach(var rule in Items(rules)){
                var properties=new JObject();
                var variables=new JObject();
                var plan=new JArray();
                void Flush(){
                    if(properties.HasValues)plan.Add(properties);
                    properties=new JObject();
                }
                foreach(var p in Items(rule.FindPropertyRelative("m_Properties"))){
                    var name=PropertyName(p);
                    if(SheetKey(name) is "textShadow" or "unityTextOutline" or "unityTextOutlineWidth")
                        panelTextEffects=true;
                    var sequence=Items(p.FindPropertyRelative("m_Values")).ToArray();
                    bool variable=name.StartsWith("--",StringComparison.Ordinal);
                    bool keyword=sequence.Length==1&&sequence[0].FindPropertyRelative("m_ValueType").intValue==1;
                    if(keyword&&sequence[0].FindPropertyRelative("valueIndex").intValue==1){
                        string key=SheetKey(name);
                        if(key=="backgroundColor"){properties[key]=V(Color.clear);continue;}
                        if(key=="unityFontDefinition"){properties[key]=JValue.CreateNull();continue;}
                        if(key=="cursor"){properties[key]="default";continue;}
                        if(key is "paddingRight" or "paddingLeft" or "paddingTop" or "paddingBottom" or
                            "marginRight" or "marginLeft" or "marginTop" or "marginBottom"){properties[key]=0;continue;}
                    }
                    bool animated=name=="animation"||name.StartsWith("animation-",StringComparison.Ordinal)||name=="-unity-animation-clip";
                    if(animated)PanelClips();
                    bool surface=name is "box-shadow" or "letter-spacing" or "z-index" or "-unity-font-definition" or "-unity-font" or "-unity-material";
                    if(surface)data["panelSurfaces"]=true;
                    bool grid=name.StartsWith("grid-",StringComparison.Ordinal);
                    if(grid||name is "justify-self" or "justify-items")data["panelGrid"]=true;
                    bool background=name is "aspect-ratio" or "background-position" or "background-position-x" or
                        "background-position-y" or "background-size" or "background-repeat" or "-unity-slice-type";
                    if(background)data["panelBackgrounds"]=true;
                    if(name=="-unity-curvature")EnablePanelCurves();
                    bool filter=name is "filter" or "backdrop-filter";
                    if(filter)data["panelFilters"]=true;
                    if(variable||animated||grid||surface||background||filter||name=="-unity-curvature"||name=="text-shadow"||name=="-unity-text-outline"||name=="transform-origin"||
                        name is "flex" or "background-image"||name=="cursor"&&(sequence.Length>1||sequence.Length==1&&sequence[0].FindPropertyRelative("m_ValueType").intValue is 5 or 6 or 12)||keyword&&name is ("flex-basis" or "min-width" or "min-height" or
                            "max-width" or "max-height" or "width" or "height" or "left" or "top" or "right" or "bottom")||
                        sequence.Any(v=>v.FindPropertyRelative("m_ValueType").intValue==10)){
                        int offset=0;
                        var tokens=Tokens(sequence,ref offset,sequence.Length);
                        if(tokens==null||tokens.Count==0){warnings.Add(name);continue;}
                        if(variable&&name=="--unity-image")data["panelIcons"]=true;
                        if(variable)variables[name]=tokens;
                        else{
                            var expression=Expression(name,tokens);
                            if(expression==null){warnings.Add(name);continue;}
                            Flush();
                            plan.Add(expression);
                        }
                        continue;
                    }
                    var values=sequence.Select(Decode).ToArray();
                    if(name=="transition"||name.StartsWith("transition-",StringComparison.Ordinal)){
                        if(!TransitionProperty(name,values,properties))warnings.Add(name);
                        continue;
                    }
                    if(values.Any(v=>v!=null&&(v.Type==JTokenType.Null||v is JObject obj&&obj["time"]!=null))){
                        warnings.Add(name);continue;
                    }
                    var words=values.Select(v=>v?.Type==JTokenType.String?v.ToString():null).ToArray();
                    if(!StyleProperty(name,words,values,properties))warnings.Add(name);
                }
                if(plan.Count>0){
                    Flush();
                    properties["$plan"]=plan;
                }
                if(variables.HasValues)properties["$vars"]=variables;
                propertySets.Add(properties);
            }
            foreach(var (complex,index) in Selectors()){
                if(index<0||index>=propertySets.Count||!propertySets[index].HasValues)continue;
                var conditions=new JArray();
                bool valid=true;
                foreach(var selector in Items(complex.FindPropertyRelative("m_Selectors"))){
                    int parent=selector.FindPropertyRelative("m_PreviousRelationship").intValue;
                    var tests=new JArray(parent);
                    if(parent<0||parent>2)valid=false;
                    foreach(var part in Items(selector.FindPropertyRelative("m_Parts"))){
                        var word=part.FindPropertyRelative("m_Value").stringValue;
                        switch(part.FindPropertyRelative("m_Type").intValue){
                            case 1:break;
                            case 2:tests.Add(word);break;
                            case 3:tests.Add("."+word);break;
                            case 4:
                                if(word is not ("root" or "hover" or "active" or "checked" or "disabled" or "enabled" or "focus" or "inactive"))valid=false;
                                tests.Add(":"+word);break;
                            case 6:tests.Add("#"+word);break;
                            default:valid=false;break;
                        }
                    }
                    conditions.Add(tests);
                }
                if(!valid||conditions.Count==0||conditions.Count>32){warnings.Add("selector");continue;}
                var specificity=complex.FindPropertyRelative("m_Specificity");
                if(specificity?.propertyType==SerializedPropertyType.Generic)
                    specificity=specificity.FindPropertyRelative("m_Score");
                if(specificity?.propertyType!=SerializedPropertyType.Integer)
                    throw new NotSupportedException("Unknown imported selector specificity.");
                result.Add(new JObject{{"specificity",specificity.intValue},
                    {"parts",conditions},{"index",index}});
            }
            if(warnings.Count>0)report.Warn("PS195",path,sheet.name+" uses USS features outside runtime styling. Review "+
                string.Join(", ",warnings.Take(10))+(warnings.Count>10?" and other declarations.":"."));
        }
    }
}
