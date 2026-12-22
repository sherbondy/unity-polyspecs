using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UIE=UnityEngine.UIElements;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // The measured rectangle includes the classes present when UXML is
        // instantiated. A removed rule must reveal the inline or theme value
        // underneath it. Probe only the detached panel owned by the exporter.
        void PanelDefaults(IEnumerable<(UIE.VisualElement element,JObject node)> elements,int start,Action measure)
        {
            var sources=sheetNodes.Skip(start).Where(row=>row.sheets.Length>0)
                .ToDictionary(row=>row.node,row=>row.sheets);
            if(sources.Count==0)return;
            var entries=elements.Select(pair=>(pair.element,pair.node,initial:VisualValues(pair.element.resolvedStyle))).ToArray();
            // Resolved percentage offsets collapse to zero on display:none.
            // The initial probe expanded every hidden ancestor individually.
            foreach(var item in entries)if(item.node["translate"] is JArray vector&&vector.Count==3)
                item.initial["translate"]=new JObject{{"x",vector[0]},{"y",vector[1]},{"z",vector[2]}};
            var changed=new List<(UIE.VisualElement element,UIE.StyleSheet sheet)>();
            try{
                foreach(var item in entries){
                    if(!sources.TryGetValue(item.node,out var attached))continue;
                    foreach(var sheet in attached){
                        if(!item.element.styleSheets.Remove(sheet))continue;
                        changed.Add((item.element,sheet));
                    }
                }
                if(changed.Count==0)return;
                measure();
                foreach(var item in entries){
                    var defaults=VisualValues(item.element.resolvedStyle);
                    foreach(var prop in defaults.Properties().ToArray()){
                        if(JToken.DeepEquals(prop.Value,item.initial[prop.Name])||
                            prop.Name=="visibility"&&item.node["visibility"]==null)prop.Remove();
                    }
                    if(defaults.Count>0)item.node["styleBase"]=defaults;
                }
            }finally{
                foreach(var entry in changed)entry.element.styleSheets.Add(entry.sheet);
            }
        }

        // A C#-created control has no UXML rectangle. Measure the installed
        // theme on the temporary panel, without the document's own USS
        // (the script can add/remove those sheets after construction).
        static JObject ControlDefaults(UIE.IPanel panel,Action measure)
        {
            var host=new UIE.VisualElement();
            host.style.position=UIE.Position.Absolute;
            host.style.width=400;host.style.height=1200;
            var elements=new UIE.VisualElement[]{
                new UIE.TextElement(),new UIE.Label(),new UIE.Button(),
                new UIE.Toggle(),new UIE.Slider(),new UIE.SliderInt(),new UIE.MinMaxSlider(),
                new UIE.TextField(),new UIE.IntegerField(),new UIE.FloatField(),
                new UIE.EnumField(),new UIE.DropdownField(),new UIE.RadioButton(),new UIE.ProgressBar()
            };
            var defaults=new JObject();
            try{
                foreach(var e in elements)host.Add(e);
                panel.visualTree.Add(host);
                measure();
                var basis=VisualValues(host.resolvedStyle);
                JObject Read(UIE.VisualElement e,JObject prior){
                    var row=VisualValues(e.resolvedStyle);
                    foreach(var prop in row.Properties().ToArray()){
                        string k=prop.Name;
                        bool spacing=k.StartsWith("padding",StringComparison.Ordinal)||k.StartsWith("margin",StringComparison.Ordinal)||
                                     k.StartsWith("border",StringComparison.Ordinal);
                        bool inherited=k is "fontSize" or "color";
                        bool appearance=k is "unityTextAlign" or "backgroundColor" or "whiteSpace" or "flexShrink" or "flexGrow" or "alignSelf";
                        if(!(spacing||appearance||inherited)||((!inherited||prior!=null)&&JToken.DeepEquals(prop.Value,prior?[k]??basis[k])))prop.Remove();
                    }
                    return row;
                }
                var normal=elements.Select(e=>Read(e,null)).ToArray();
                for(int i=0;i<elements.Length;i++)defaults[elements[i].GetType().Name]=normal[i];
                void Save(string selector)
                {
                    measure();
                    for(int i=0;i<elements.Length;i++){
                        var diff=Read(elements[i],normal[i]);
                        if(diff.HasValues)normal[i][selector]=diff;
                    }
                }
                // Some custom themes override default hover/focus/press
                // colors without a USS rule on the source document. Apply
                // their pseudo states on the temporary controls only.
                const System.Reflection.BindingFlags flags=System.Reflection.BindingFlags.Instance|
                    System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Public;
                var state=typeof(UIE.VisualElement).GetProperty("pseudoStates",flags);
                if(state?.CanWrite==true&&state.CanRead&&state.PropertyType.IsEnum){
                    var initial=elements.Select(e=>state.GetValue(e)).ToArray();
                    foreach(string name in new[]{"Focus","Hover","Active"}){
                        if(!Enum.TryParse(state.PropertyType,name,out var bit))continue;
                        for(int i=0;i<elements.Length;i++)
                            state.SetValue(elements[i],Enum.ToObject(state.PropertyType,Convert.ToInt32(initial[i])|Convert.ToInt32(bit)));
                        Save(":"+name.ToLowerInvariant());
                    }
                    for(int i=0;i<elements.Length;i++)state.SetValue(elements[i],initial[i]);
                }
                foreach(var e in elements)e.SetEnabled(false);
                Save(":disabled");
                return defaults;
            }finally{host.RemoveFromHierarchy();}
        }
        static JObject VisualValues(UIE.IResolvedStyle s)
        {
            var t=s.translate;
            var values=new JObject{
                {"display",(int)s.display},{"position",(int)s.position},{"visibility",(int)s.visibility},
                {"opacity",s.opacity},{"color",V(s.color)},{"backgroundColor",V(s.backgroundColor)},
                {"flexDirection",(int)s.flexDirection},{"flexGrow",s.flexGrow},{"flexShrink",s.flexShrink},
                {"justifyContent",(int)s.justifyContent},{"alignItems",(int)s.alignItems},
                {"alignSelf",(int)s.alignSelf},{"alignContent",(int)s.alignContent},{"flexWrap",(int)s.flexWrap},
                {"unityBackgroundImageTintColor",V(s.unityBackgroundImageTintColor)},{"letterSpacing",s.letterSpacing},{"whiteSpace",(int)s.whiteSpace},{"unityTextAlign",(int)s.unityTextAlign},
                {"textOverflow",(int)s.textOverflow},{"fontSize",s.fontSize},
                {"unityTextOutlineWidth",s.unityTextOutlineWidth},{"unityTextOutlineColor",V(s.unityTextOutlineColor)},
                {"rotate",s.rotate.angle.ToDegrees()},{"scale",V(s.scale.value)},
                {"translate",new JObject{{"x",t.x},{"y",t.y},{"z",t.z}}},
#if UNITY_6000_7_OR_NEWER
                {"rowGap",s.rowGap},{"columnGap",s.columnGap},{"zIndex",s.zIndex.keyword==UIE.StyleKeyword.Undefined?(JToken)s.zIndex.value:new JObject{{"keyword",(int)s.zIndex.keyword}}},
                {"backgroundImage",s.backgroundImage.gradient.IsEmpty()?new JObject():new JObject{{"gradient",SavedGradient(s.backgroundImage.gradient)}}},
                {"boxShadow",SavedShadow(s.boxShadow)},
#endif
                {"paddingTop",s.paddingTop},{"paddingRight",s.paddingRight},{"paddingBottom",s.paddingBottom},{"paddingLeft",s.paddingLeft},
                {"marginTop",s.marginTop},{"marginRight",s.marginRight},{"marginBottom",s.marginBottom},{"marginLeft",s.marginLeft},
                {"borderTopWidth",s.borderTopWidth},{"borderRightWidth",s.borderRightWidth},
                {"borderBottomWidth",s.borderBottomWidth},{"borderLeftWidth",s.borderLeftWidth},
                {"borderTopColor",V(s.borderTopColor)},{"borderRightColor",V(s.borderRightColor)},
                {"borderBottomColor",V(s.borderBottomColor)},{"borderLeftColor",V(s.borderLeftColor)},
                {"borderTopLeftRadius",s.borderTopLeftRadius},{"borderTopRightRadius",s.borderTopRightRadius},
                {"borderBottomLeftRadius",s.borderBottomLeftRadius},{"borderBottomRightRadius",s.borderBottomRightRadius}
            };
#if UNITY_6000_7_OR_NEWER
            GridProperties(values,s);
#endif
            foreach(var prop in values.Properties().ToArray())
                if(prop.Value is JValue val&&val.Type==JTokenType.Float&&!float.IsFinite((float)val))
                    prop.Remove();
            if(!float.IsFinite(t.x)||!float.IsFinite(t.y)||!float.IsFinite(t.z))values.Remove("translate");
            return values;
        }
    }
}
