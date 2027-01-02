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
            var locked=sheetNodes.Skip(start).Where(x=>x.locks?.Length>0).Select(x=>x.node).ToHashSet();
            if(sources.Count==0&&locked.Count==0)return;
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
                if(changed.Count==0&&locked.Count==0)return;
                if(changed.Count>0)measure();
                foreach(var item in entries){
                    var defaults=VisualValues(item.element.resolvedStyle);
                    foreach(var prop in defaults.Properties().ToArray()){
                        if(JToken.DeepEquals(prop.Value,item.initial[prop.Name])||
                            prop.Name=="visibility"&&item.node["visibility"]==null)prop.Remove();
                    }
                    if(defaults.Count>0)item.node["styleBase"]=defaults;
                }
#if UNITY_6000_7_OR_NEWER
                // Clear(true) can remove UXML declarations, including on an
                // element with no custom sheet. Measure only this disposable
                // tree, after capturing all authored values and overrides.
                if(locked.Count>0){
                    static float Finite(float x)=>float.IsFinite(x)?x:0;
                    var reset=entries.Where(item=>locked.Contains(item.node)).ToArray();
                    foreach(var item in reset)item.element.style.Clear(true);
                    measure();
                    foreach(var item in reset){
                        var e=item.element;
                        var r=e.layout;
                        var baseline=new JObject{
                            {"rect",new JArray(Finite(r.x),Finite(r.y),Finite(r.width),Finite(r.height))},
                            {"styleBase",VisualValues(e.resolvedStyle)}
                        };
                        CaptureSizing(e,baseline);
                        CaptureGrid(e,baseline);
                        CaptureBackground(e,baseline);
                        item.node["withoutInline"]=baseline;
                    }
                }
#endif
            }finally{
                foreach(var entry in changed)entry.element.styleSheets.Add(entry.sheet);
            }
        }

#if UNITY_6000_7_OR_NEWER
        // Some panel snapshots are collected before the script graph is
        // complete. Exclude these theme rows at link time if no popup uses
        // them. Menu instances have no UXML box and are built after load.
        readonly List<JObject> pendingMenuStyles = new();
        static JObject MenuDefaults(UIE.VisualElement host,Action measure)
        {
            // Keep the theme's hierarchy for descendant selectors without
            // opening a menu, registering handlers or changing panel focus.
            const string root="unity-base-dropdown",prefix=root+"__";
            var nodes=new Dictionary<string,UIE.VisualElement>();
            T Part<T>(UIE.VisualElement parent,string key) where T:UIE.VisualElement,new()
            {
                var e=new T();e.AddToClassList(key);
                nodes.Add(key,e);parent.Add(e);
                return e;
            }
            var overlay=Part<UIE.VisualElement>(host,root);
            try{
                var outer=Part<UIE.VisualElement>(overlay,prefix+"container-outer");
                var scroll=Part<UIE.ScrollView>(outer,prefix+"container-inner");
                var item=Part<UIE.VisualElement>(scroll,prefix+"item");
                var content=Part<UIE.VisualElement>(item,prefix+"item-content");
                var check=Part<UIE.VisualElement>(content,prefix+"checkmark");
                var label=Part<UIE.Label>(content,prefix+"label");
                var separator=Part<UIE.VisualElement>(scroll,prefix+"separator");
                label.text="M";
                overlay.style.width=360;overlay.style.height=200;
                // Give the layout engine a definite cross axis. Do not
                // archive this test width as part of the skin.
                outer.style.width=180;
                measure();
                if(outer.resolvedStyle.position!=UIE.Position.Absolute&&overlay.resolvedStyle.position!=UIE.Position.Absolute)
                    return null;
                var rows=new JObject();
                var plain=VisualValues(host.resolvedStyle);
                JObject Collect(UIE.VisualElement e,JObject previous=null)
                {
                    var current=VisualValues(e.resolvedStyle);
                    foreach(var prop in current.Properties().ToArray()){
                        string k=prop.Name;
                        if(k is "translate" or "rotate" or "scale" or "zIndex" or "display" or "visibility"||
                            JToken.DeepEquals(prop.Value,(previous??plain)[k]))prop.Remove();
                    }
                    return current;
                }
                foreach(var (name,element) in nodes){
                    var style=Collect(element);
                    var s=element.resolvedStyle;
                    if(element==check||element==separator){
                        if(s.height>0&&float.IsFinite(s.height))style["height"]=s.height;
                        if(element==check&&s.width>0&&float.IsFinite(s.width))style["width"]=s.width;
                    }
                    if(element==item&&s.height>0&&float.IsFinite(s.height))style["minHeight"]=s.height;
                    if(element==label)style["color"]=V(s.color);
                    if(style.HasValues)rows[name]=style;
                }
                var states=typeof(UIE.VisualElement).GetProperty("pseudoStates",
                    System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Public);
                var targets=new UIE.VisualElement[]{item,label,check};
                var normal=targets.ToDictionary(e=>e,e=>VisualValues(e.resolvedStyle));
                void Sample(string selector)
                {
                    measure();
                    foreach(var e in targets){
                        var diff=Collect(e,normal[e]);
                        if(!diff.HasValues)continue;
                        var key=nodes.First(pair=>pair.Value==e).Key;
                        if(rows[key]==null)rows[key]=new JObject();
                        rows[key][selector]=diff;
                    }
                }
                if(states?.CanWrite==true&&states.CanRead&&states.PropertyType.IsEnum){
                    var saved=states.GetValue(item);
                    foreach(var key in new[]{"Hover","Active","Checked"}){
                        if(!Enum.TryParse(states.PropertyType,key,out var flag))continue;
                        states.SetValue(item,Enum.ToObject(states.PropertyType,Convert.ToInt32(saved)|Convert.ToInt32(flag)));
                        Sample(":"+key.ToLowerInvariant());
                    }
                    states.SetValue(item,saved);
                }
                item.SetEnabled(false);Sample(":disabled");
                return rows;
            }finally{overlay.RemoveFromHierarchy();}
        }
#endif
        // A C#-created control has no UXML rectangle. Measure the installed
        // theme on the temporary panel, without the document's own USS
        // (the script can add/remove those sheets after construction).
        JObject ControlDefaults(UIE.IPanel panel,Action measure)
        {
            var host=new UIE.VisualElement();
            host.style.position=UIE.Position.Absolute;
            host.style.width=400;host.style.height=1200;
            // A split view needs both panes before the layout pass.
            static UIE.TwoPaneSplitView Split(UIE.TwoPaneSplitViewOrientation orientation)
            {
                var view=new UIE.TwoPaneSplitView(0,100,orientation);
                view.Add(new UIE.VisualElement());
                view.Add(new UIE.VisualElement());
                return view;
            }
            var split=Split(UIE.TwoPaneSplitViewOrientation.Horizontal);
            var vertical=Split(UIE.TwoPaneSplitViewOrientation.Vertical);
            var elements=new UIE.VisualElement[]{
                new UIE.TextElement(),new UIE.Label(),new UIE.Button(),
                new UIE.Toggle(),new UIE.Slider(),new UIE.SliderInt(),new UIE.MinMaxSlider(),
                new UIE.TextField(),new UIE.IntegerField(),new UIE.FloatField(),
                new UIE.EnumField(),new UIE.DropdownField(),new UIE.RadioButton(),new UIE.ProgressBar(),
                new UIE.HelpBox(),new UIE.GroupBox(),new UIE.RadioButtonGroup(),new UIE.Foldout(),
                new UIE.TabView(),new UIE.Tab(),new UIE.ToggleButtonGroup(),
                split
            };
            var defaults=new JObject();
            try{
                foreach(var e in elements)host.Add(e);
                vertical.style.position=UIE.Position.Absolute;
                vertical.style.width=300;vertical.style.height=260;
                host.Add(vertical);
                // The input, its scroll container and the actual text are
                // distinct style targets. Read the installed theme using
                // temporary controls, including narrow and scrolling views.
                var fixedLines=new UIE.TextField{multiline=true};
                var movingLines=new UIE.TextField{multiline=true,verticalScrollerVisibility=UIE.ScrollerVisibility.AlwaysVisible};
                foreach(var field in new[]{fixedLines,movingLines}){
                    field.style.width=300;
                    field.style.height=96;
                    host.Add(field);
                }
                panel.visualTree.Add(host);
                measure();
#if UNITY_6000_7_OR_NEWER
                var menu=MenuDefaults(host,measure);
                if(menu!=null){defaults["$menu"]=menu;pendingMenuStyles.Add(defaults);}
                measure();
#endif
                // The first geometry pass reserves the measured drag-line
                // anchor width or height on the split content container.
                var right=split.contentContainer.resolvedStyle.paddingRight;
                var bottom=vertical.contentContainer.resolvedStyle.paddingBottom;
                if(float.IsFinite(right)&&float.IsFinite(bottom)&&(right>0||bottom>0))
                    defaults["$divider"]=new JArray(right,bottom);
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
                void Entry(UIE.VisualElement field,string id)
                {
                    var input=UIE.UQueryExtensions.Q<UIE.VisualElement>(field,className:"unity-base-text-field__input");
                    var leaf=input!=null?UIE.UQueryExtensions.Q<UIE.TextElement>(input):null;
                    if(leaf==null)return;
                    JObject Box(UIE.VisualElement element){
                        var style=VisualValues(element.resolvedStyle);
                        // Preserve zero values when switching between layouts.
                        return new JObject(style.Properties().Where(p=>
                            p.Name.StartsWith("padding",StringComparison.Ordinal)||
                            p.Name.StartsWith("margin",StringComparison.Ordinal)||
                            p.Name.StartsWith("border",StringComparison.Ordinal)&&p.Name.EndsWith("Width",StringComparison.Ordinal)));
                    }
                    var box=Box(input);
                    box["unityTextAlign"]=(int)input.resolvedStyle.unityTextAlign;
                    var row=new JObject{{"input",box},{"text",Box(leaf)}};
                    if(!ReferenceEquals(leaf.parent,input))row["shell"]=Box(leaf.parent);
                    if(field==movingLines){
                        var scroll=UIE.UQueryExtensions.Q<UIE.ScrollView>(input);
                        float gutter=input.contentRect.width-(scroll?.contentViewport?.layout.width??input.contentRect.width);
                        if(gutter>=0&&float.IsFinite(gutter))row["gutter"]=gutter;
                    }
                    defaults["$input"+id]=row;
                }
                foreach(var e in elements)
                    if(e is UIE.TextField or UIE.FloatField or UIE.IntegerField)Entry(e,e.GetType().Name);
                Entry(fixedLines,"Multiline");
                Entry(movingLines,"Scroll");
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
                {"unityBackgroundImageTintColor",V(s.unityBackgroundImageTintColor)},{"letterSpacing",s.letterSpacing},{"wordSpacing",s.wordSpacing},{"unityParagraphSpacing",s.unityParagraphSpacing},{"whiteSpace",(int)s.whiteSpace},{"unityTextAlign",(int)s.unityTextAlign},
                {"textOverflow",(int)s.textOverflow},{"fontSize",s.fontSize},
                {"unityTextOutlineWidth",s.unityTextOutlineWidth},{"unityTextOutlineColor",V(s.unityTextOutlineColor)},
                {"rotate",s.rotate.angle.ToDegrees()},{"scale",V(s.scale.value)},
                {"translate",new JObject{{"x",t.x},{"y",t.y},{"z",t.z}}},
#if UNITY_6000_7_OR_NEWER
                {"rowGap",s.rowGap},{"columnGap",s.columnGap},{"zIndex",s.zIndex.keyword==UIE.StyleKeyword.Undefined?(JToken)s.zIndex.value:new JObject{{"keyword",(int)s.zIndex.keyword}}},
                {"backgroundImage",s.backgroundImage.gradient.IsEmpty()?new JObject():new JObject{{"gradient",SavedGradient(s.backgroundImage.gradient)}}},
                {"boxShadow",SavedShadow(s.boxShadow)},
                {"unityCurvature",SavedCurvature(s.unityCurvature)},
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
