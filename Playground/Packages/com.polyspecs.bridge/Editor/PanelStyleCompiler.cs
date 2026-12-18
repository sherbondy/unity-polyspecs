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
                .Concat(new[]{"all","margin","padding","border-color","border-radius","border-width","flex",
                    "transition","background-position","-unity-text-outline","-unity-font-style","-unity-text-overflow-position"});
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
                case "flexDirection":return EnumValue<UIE.FlexDirection>();
                case "alignItems":case "alignSelf":return EnumValue<UIE.Align>();
                case "justifyContent":return EnumValue<UIE.Justify>();
                case "unityTextAlign":return EnumValue<TextAnchor>();
                case "unityFontStyle":key="unityFontStyleAndWeight";return EnumValue<FontStyle>();
                case "backgroundColor":case "color":case "unityBackgroundImageTintColor":
                    if(a is JArray){output[key]=a;return true;}
                    if(words[0]=="transparent"){output[key]=V(Color.clear);return true;}
                    if(words[0]!=null&&ColorUtility.TryParseHtmlString(words[0],out var tint)){output[key]=V(tint);return true;}
                    return false;
                case "opacity":case "fontSize":case "flexGrow":case "flexShrink":case "rotate":
                    if(!Number(a))return false;
                    output[key]=a;return true;
                case "left":case "top":case "bottom":case "right":case "width":case "height":
                case "paddingLeft":case "paddingTop":case "paddingBottom":case "paddingRight":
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
            var propertySets=new JArray();
            fields["declarations"]=propertySets;
            foreach(var rule in Items(rules)){
                var properties=new JObject();
                foreach(var p in Items(rule.FindPropertyRelative("m_Properties"))){
                    var name=PropertyName(p);
                    var values=Items(p.FindPropertyRelative("m_Values")).Select(Decode).ToArray();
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
