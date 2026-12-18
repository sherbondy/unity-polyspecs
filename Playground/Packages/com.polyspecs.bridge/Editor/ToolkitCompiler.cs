using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UIE=UnityEngine.UIElements;
using Object=UnityEngine.Object;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Class membership affects matching. Interned class IDs depend on
        // Editor load order and must not affect a saved Lens. Keep the
        // cascade (style sheets and rules) in its authored order.
        internal static IEnumerable<string> ExportClassNames(UIE.VisualElement element)
        {
#if UNITY_6000_7_OR_NEWER
            return element.GetClasses().OrderBy(name=>name,StringComparer.Ordinal);
#else
            return element.GetClasses();
#endif
        }

        UIE.PanelSettings defaultPanel;
        readonly HashSet<UIE.VisualTreeAsset> documents=new HashSet<UIE.VisualTreeAsset>();
        readonly Dictionary<UIE.VisualTreeAsset,JObject> treeFields=new Dictionary<UIE.VisualTreeAsset,JObject>();
        readonly Dictionary<UIE.VisualTreeAsset,List<UIE.StyleSheet>> themes=new Dictionary<UIE.VisualTreeAsset,List<UIE.StyleSheet>>();
        static readonly Rect UnitGraphic=new Rect(-.5f,-.5f,1,1);
        JObject Toolkit()
        {
            if(data["toolkit"]==null){
                data["toolkit"]=new JObject{{"graphic",assets.Quad(UnitGraphic,Color.white)[0]},{"reticle",assets.Reticle()}};
                data["ui"]=true;
                data["scroll"]=true;
                data["clip"]=true;
                if(data["xr"]==null)data["xr"]=new JObject{{"hands",true}};
            }
            return (JObject)data["toolkit"];
        }
        void EnableLists()
        {
            Toolkit();
            data["collections"]=true;
            data["lists"]=true;
            data["scrollers"]=true;
        }
        void CaptureScroll(UIE.ScrollView view,JObject node)
        {
            data["scrollers"]=true;
            if(view==null)return;
            node["scroll"]=new JObject{
                {"horizontalScrollerVisibility",(int)view.horizontalScrollerVisibility},
                {"verticalScrollerVisibility",(int)view.verticalScrollerVisibility},
                {"verticalPageSize",view.verticalPageSize},{"horizontalPageSize",view.horizontalPageSize},
                {"touchScrollBehavior",(int)view.touchScrollBehavior},
                {"mouseWheelScrollSize",view.mouseWheelScrollSize},
                {"scrollDecelerationRate",view.scrollDecelerationRate},{"elasticity",view.elasticity}
            };
        }
        void CaptureList(UIE.ListView list,JObject node,string path,HashSet<string> warnings)
        {
            EnableLists();
            CaptureScroll(UIE.UQueryExtensions.Q<UIE.ScrollView>(list),node);
            var options=new JObject{
                {"fixedItemHeight",list.fixedItemHeight},{"selectionType",(int)list.selectionType},
                {"showAlternatingRowBackgrounds",(int)list.showAlternatingRowBackgrounds},
                {"showBorder",list.showBorder},{"virtualizationMethod",(int)list.virtualizationMethod},
                {"bindingSourceSelectionMode",(int)list.bindingSourceSelectionMode}
            };
            if(list.itemTemplate)options["template"]=Reference(list.itemTemplate,path+"/itemTemplate");
            if(list.reorderable||list.showAddRemoveFooter||list.showFoldoutHeader||
                list.horizontalScrollingEnabled)warnings.Add("ListView reorder, header, footer or horizontal scrolling");
            if(list.virtualizationMethod==UIE.CollectionVirtualizationMethod.DynamicHeight)
                warnings.Add("ListView estimated row heights");
            node["list"]=options;
        }

        void EnablePanelFields()
        {
            Toolkit();
            data["editFields"]=true;
            data["keyboard"]=true;
        }

        void CaptureField<T>(UIE.TextInputBaseField<T> field,JObject node,string format=null)
        {
            EnablePanelFields();
            var edit=field.textEdition;
            var selection=field.textSelection;
            node["label"]=field.label;
            node["text"]=field.text;
            if(typeof(T)==typeof(long)||typeof(T)==typeof(ulong)){
                data["i64"]=true;
                node["value"]=Convert.ToString(field.value,System.Globalization.CultureInfo.InvariantCulture);
            }else node["value"]=field.value is null?JValue.CreateNull():JToken.FromObject(field.value);
            var options=new JObject{
                {"maxLength",field.maxLength},{"isPasswordField",field.isPasswordField},
                {"maskChar",(int)field.maskChar},{"isReadOnly",field.isReadOnly},{"isDelayed",field.isDelayed},
                {"selectAllOnFocus",field.selectAllOnFocus},{"selectAllOnMouseUp",field.selectAllOnMouseUp},
                {"isSelectable",selection.isSelectable},{"placeholder",edit.placeholder??""},
                {"hidePlaceholderOnFocus",edit.hidePlaceholderOnFocus},{"keyboardType",(int)field.keyboardType},
                {"hideMobileInput",field.hideMobileInput},{"autoCorrection",field.autoCorrection},
                {"multiline",(object)field is UIE.TextField text&&text.multiline}
            };
            if(format!=null)options["formatString"]=format;
            node["entry"]=options;
            // Measure the text inside the control, keeping the caption and
            // background separate. The native input subtree is never cloned.
            var caption=field.labelElement;
            if(caption!=null&&caption.layout.width>0&&float.IsFinite(caption.layout.width))
                node["captionWidth"]=caption.layout.width;
            var body=UIE.UQueryExtensions.Query<UIE.TextElement>(field).ToList()
                .LastOrDefault(t=>t!=caption);
            if(body!=null){
                var resolved=body.resolvedStyle;
                node["color"]=V(resolved.color);
                node["align"]=(int)resolved.unityTextAlign;
                if(resolved.fontSize>0&&float.IsFinite(resolved.fontSize))node["fontSize"]=resolved.fontSize;
                UIE.VisualElement parent=body;
                while(parent!=null&&parent!=field){
                    var ink=parent.resolvedStyle.backgroundColor;
                    if(ink.a>0){node["entryBackground"]=V(ink);break;}
                    parent=parent.parent;
                }
            }
        }

        // Unity 6.2+ stores these fields on world-space UI. Look them up
        // by serialized name so the package also compiles on 6000.0.
        bool CapturePanelInput(Component component,string path)
        {
            if(component.GetType().FullName!="UnityEngine.UIElements.PanelInputConfiguration")return false;
            if(!Standalone||component is Behaviour behaviour&&!behaviour.enabled||!component.gameObject.activeInHierarchy)return true;
            using var so=new SerializedObject(component);
            var settings=so.FindProperty("m_Settings");
            if(settings==null)return true;
            var input=new JObject{
                {"enabled",settings.FindPropertyRelative("m_ProcessWorldSpaceInput")?.boolValue??true},
                {"layers",settings.FindPropertyRelative("m_InteractionLayers")?.intValue??-1}
            };
            float distance=settings.FindPropertyRelative("m_MaxInteractionDistance")?.floatValue??float.PositiveInfinity;
            if(float.IsFinite(distance))input["range"]=Mathf.Max(0,distance);
            if(settings.FindPropertyRelative("m_DefaultEventCameraIsMainCamera")?.boolValue==false||
               settings.FindPropertyRelative("m_EventCameras")?.arraySize>0)
                report.Warn("PS162",path,"World-space UI uses the main Lens camera and tracked pointers. Check custom event cameras.");
            data["panelInput"]=input;
            return true;
        }
        internal static bool UsesPanelCollider(GameObject owner)
        {
            if(!owner.TryGetComponent<UIE.UIDocument>(out var doc)||!doc.panelSettings)return false;
            using var settings=new SerializedObject(doc.panelSettings);
            return settings.FindProperty("m_RenderMode")?.intValue==1&&
                settings.FindProperty("m_ColliderUpdateMode")?.intValue==0;
        }
        void CaptureDocument(JObject n,UIE.UIDocument doc,string path)
        {
            if(!Standalone){
                report.Warn("PS146",path,"UIDocument requires a standalone UI Toolkit export. The object preview does not capture panel pixels.");
                return;
            }
            Toolkit();
            if(!defaultPanel)defaultPanel=doc.panelSettings;
            var panel=doc.panelSettings;
            var settings=panel?Reference(panel,path):JValue.CreateNull();
            var tree=doc.visualTreeAsset;
            if(tree)documents.Add(tree);
            var entry=new JObject{{"enabled",doc.enabled},{"order",doc.sortingOrder},{"settings",settings},
                {"asset",tree?Reference(tree,path):JValue.CreateNull()}};
            n["document"]=entry;
            if(panel){
                using var so=new SerializedObject(panel);
                if(so.FindProperty("m_RenderMode")?.intValue==1){
                    using var view=new SerializedObject(doc);
                    float pixels=so.FindProperty("m_PixelsPerUnit")?.floatValue??100;
                    var mode=view.FindProperty("m_WorldSpaceSizeMode")?.intValue??0;
                    var width=view.FindProperty("m_WorldSpaceWidth")?.floatValue??0;
                    var height=view.FindProperty("m_WorldSpaceHeight")?.floatValue??0;
                    var pivot=view.FindProperty("m_Pivot")?.intValue??0;
                    entry["space"]=new JObject{{"pixels",pixels>0?pixels:100},{"mode",mode},{"pivot",pivot},
                        {"width",width},{"height",height}};
                    if(so.FindProperty("m_ColliderUpdateMode")?.intValue==0){
                        entry["space"]["autoCollider"]=true;
                        entry["space"]["isTrigger"]=so.FindProperty("m_ColliderIsTrigger")?.boolValue??false;
                    }
                    entry["layout"]=PanelLayout(tree,panel,path,null,doc);
                    if(mode==0||doc.parentUI)
                        report.Warn("PS162",path,"Check dynamic sizing or nested world-space documents. Bounds use the measured layout.");
                }else if(!tree||panel!=defaultPanel)entry["layout"]=PanelLayout(tree,panel,path);
            }
            // This diagnostic concerns the UXML/USS snapshot. A script-only
            // document has no template to flatten or stylesheet to resolve.
            if(tree)report.Warn("PS146",path,"UI Toolkit uses a measured UXML layout. Check font metrics, flex changes, class styles, scrolling and panel placement.");
        }
        bool ToolkitAsset(ScriptableObject asset,JObject fields,string path)
        {
            if(asset is UIE.StyleSheet sheet){
                CaptureStyleSheet(sheet,fields,path);
                return true;
            }
            if(asset is UIE.VisualTreeAsset tree){
                Toolkit();
                treeFields[tree]=fields;
                fields["layout"]=PanelLayout(tree,defaultPanel,path);
                return true;
            }
            if(asset is UIE.PanelSettings panel){
                fields["resolution"]=V(panel.referenceResolution);
                fields["sortingOrder"]=panel.sortingOrder;
                fields["match"]=panel.match;
                fields["matchScreen"]=panel.scaleMode==UIE.PanelScaleMode.ScaleWithScreenSize&&panel.screenMatchMode==UIE.PanelScreenMatchMode.MatchWidthOrHeight;
                return true;
            }
            return false;
        }
        void FinishTemplates()
        {
            // A cloned UXML fragment often has no stylesheet of its own.
            // Resolve its selectors and intrinsic size under each reachable
            // host theme once, then reuse those records for every runtime copy.
            int count=0;
            foreach(var host in documents.OrderBy(t=>assetIds[t])){
                if(!treeFields.TryGetValue(host,out var fields)||!themes.TryGetValue(host,out var sheets))continue;
                var key="t"+assetIds[host];
                fields["theme"]=key;
                foreach(var pair in treeFields.OrderBy(p=>assetIds[p.Key])){
                    if(documents.Contains(pair.Key))continue;
                    if(++count>192){
                        report.Warn("PS157",host.name,"More than 192 template and host pairs. Remaining clones use their standalone layout.");
                        return;
                    }
                    var variants=(JObject)(pair.Value["variants"]??(pair.Value["variants"]=new JObject()));
                    variants[key]=PanelLayout(pair.Key,defaultPanel,host.name,sheets)["root"];
                }
            }
        }
        // Ask Unity's own style and layout system to resolve templates, class
        // selectors, inherited values, image assets and flex geometry. The
        // transient panel never shares a render target with the authored panel.
        JObject PanelLayout(UIE.VisualTreeAsset source,UIE.PanelSettings original,string path,List<UIE.StyleSheet> inherited=null,UIE.UIDocument world=null)
        {
            var settings=original?Object.Instantiate(original):ScriptableObject.CreateInstance<UIE.PanelSettings>();
            settings.hideFlags=HideFlags.HideAndDontSave;
            var size=settings.referenceResolution;
            if(!original||size.x<=0||size.y<=0)size=new Vector2Int(1080,720);
            var view=sceneCameras.Values.FirstOrDefault(cam=>cam&&cam.orthographic&&!cam.targetTexture);
            if(view&&!volume&&settings.scaleMode==UIE.PanelScaleMode.ScaleWithScreenSize){
                float aspect=ScreenAspect(view);
                size.y=Mathf.RoundToInt(size.x/aspect);
            }
            var target=new RenderTexture(Mathf.Clamp(size.x,64,4096),Mathf.Clamp(size.y,64,4096),0){hideFlags=HideFlags.HideAndDontSave};
            var go=new GameObject("PolySpecs measurement panel"){hideFlags=HideFlags.HideAndDontSave};
            try{
                go.SetActive(false);
                if(!world)settings.targetTexture=target;
                var doc=go.AddComponent<UIE.UIDocument>();
                if(world){
                    using var sourceDoc=new SerializedObject(world);
                    using var measuredDoc=new SerializedObject(doc);
                    foreach(var key in new[]{"m_WorldSpaceSizeMode","m_WorldSpaceWidth","m_WorldSpaceHeight","m_PivotReferenceSize","m_Pivot"}){
                        var prop=sourceDoc.FindProperty(key);
                        if(prop!=null)measuredDoc.CopyFromSerializedProperty(prop);
                    }
                    measuredDoc.ApplyModifiedPropertiesWithoutUndo();
                }
                doc.panelSettings=settings;
                if(inherited==null)doc.visualTreeAsset=source;
                go.SetActive(true);
                var root=doc.rootVisualElement;
                var panel=root?.panel;
                if(inherited!=null){
                    foreach(var sheet in inherited)if(sheet)root.styleSheets.Add(sheet);
                    var frame=new UIE.VisualElement();
                    frame.style.position=UIE.Position.Absolute;
                    frame.style.alignItems=UIE.Align.FlexStart;
                    frame.style.left=frame.style.top=0;
                    root.Add(frame);
                    root=source.Instantiate();
                    frame.Add(root);
                }else{
                    var sheets=new List<UIE.StyleSheet>();
                    for(int i=0;i<root.styleSheets.count;i++)sheets.Add(root.styleSheets[i]);
                    if(source)themes[source]=sheets;
                }
                var layout=panel?.GetType().GetMethod("ValidateLayout",BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic,
                    null,Type.EmptyTypes,null);
                if(layout==null)throw new NotSupportedException("This Unity version cannot measure UI Toolkit panels.");
                void Measure()=>layout.Invoke(panel,null);
                Measure();
                int count=0;
                var warnings=new HashSet<string>();
                float Finite(float value,float fallback=0)=>float.IsFinite(value)?value:fallback;
                JObject Element(UIE.VisualElement element,int depth)
                {
                    if(++count>4096||depth>64)throw new NotSupportedException("Split the panel into at most 4,096 elements and 64 nesting levels.");
                    var display=element.resolvedStyle.display;
                    var saved=element.style.display;
                    // Templates often start hidden. Measure the subtree with
                    // its ancestors expanded and retain the hidden flag.
                    if(display==UIE.DisplayStyle.None){element.style.display=UIE.DisplayStyle.Flex;Measure();}
                    var s=element.resolvedStyle;
                    var r=element.layout;
                    var node=new JObject{{"type",TypeKey(element.GetType())},{"name",element.name},
                        {"rect",new JArray(Finite(r.x),Finite(r.y),Finite(r.width),Finite(r.height))},
                        {"classes",new JArray(ExportClassNames(element))},{"display",(int)display},
                        {"direction",(int)s.flexDirection},{"position",(int)s.position}};
                    RecordStyles(element,node);
                    CapturePanelBindings(element,node,path,warnings);
                    if(s.visibility==UIE.Visibility.Hidden)node["visibility"]=1;
                    if(s.opacity<1)node["opacity"]=s.opacity;
                    if(s.transitionDuration!=null&&(s.transitionDuration.Any(d=>d.value>0)||s.transitionDelay.Any(d=>d.value>0))){
                        float Seconds(UIE.TimeValue t)=>t.value*(t.unit==UIE.TimeUnit.Millisecond?.001f:1f);
                        node["transition"]=new JObject{{"keys",new JArray(s.transitionProperty.Select(t=>t.ToString()))},
                            {"times",new JArray(s.transitionDuration.Select(Seconds))},
                            {"delays",new JArray(s.transitionDelay.Select(Seconds))},
                            {"easing",new JArray(s.transitionTimingFunction.Select(e=>e.ToString()))}};
                    }
                    if(!string.IsNullOrEmpty(element.tooltip))node["tooltip"]=element.tooltip;
                    if(element.tabIndex!=0)node["tabIndex"]=element.tabIndex;
                    if(element.focusable!=(element is UIE.Button or UIE.Toggle or UIE.Slider or UIE.SliderInt or UIE.DropdownField or UIE.TextField))
                        node["focusable"]=element.focusable;
                    if(element.usageHints!=UIE.UsageHints.None)node["usageHints"]=(int)element.usageHints;
                    if(!element.enabledSelf)node["enabled"]=false;
                    if(element.pickingMode==UIE.PickingMode.Ignore)node["ignore"]=true;
                    if(s.alignSelf!=UIE.Align.Auto)node["self"]=(int)s.alignSelf;
                    if(s.alignItems!=UIE.Align.Stretch)node["alignItems"]=(int)s.alignItems;
                    if(s.flexWrap!=UIE.Wrap.NoWrap){
                        node["wrap"]=(int)s.flexWrap;
                        node["alignContent"]=(int)s.alignContent;
                    }
                    if(s.justifyContent!=UIE.Justify.FlexStart)node["justify"]=(int)s.justifyContent;
                    if(s.flexGrow!=0)node["grow"]=Finite(s.flexGrow);
                    if(s.paddingTop!=0||s.paddingBottom!=0||s.paddingLeft!=0||s.paddingRight!=0)
                        node["padding"]=new JArray(s.paddingLeft,s.paddingTop,s.paddingRight,s.paddingBottom);
                    if(s.marginTop!=0||s.marginBottom!=0||s.marginLeft!=0||s.marginRight!=0)
                        node["margin"]=new JArray(s.marginLeft,s.marginTop,s.marginRight,s.marginBottom);
                    if(s.backgroundColor.a>0)node["background"]=V(s.backgroundColor);
                    if(s.scale.value!=Vector3.one)node["scale"]=V(s.scale.value);
                    if(s.translate!=Vector3.zero)node["translate"]=V(s.translate);
                    if(s.rotate.angle.value!=0)node["rotation"]=s.rotate.angle.ToDegrees();
                    var image=s.backgroundImage;
                    Sprite sprite=image.sprite;
                    Texture texture=image.texture;
                    if(element is UIE.Image picture){
                        if(picture.sprite)sprite=picture.sprite;
                        if(picture.image)texture=picture.image;
                        node["tint"]=V(picture.tintColor);
                        node["scaleMode"]=(int)picture.scaleMode;
                        if(sprite)node["imageSize"]=V(sprite.rect.size);
                        else if(texture)node["imageSize"]=new JArray(texture.width,texture.height);
                    }else if(sprite||texture)node["tint"]=V(s.unityBackgroundImageTintColor);
                    if(sprite)node["graphic"]=new JObject{{"mesh",assets.PanelMesh(sprite)},{"texture",assets.TextureId(sprite.texture)}};
                    else if(texture is Texture2D tex){
                        var part=assets.Quad(UnitGraphic,Color.white)[0];
                        part["texture"]=assets.TextureId(tex);node["graphic"]=part;
                    }
                    if(image.vectorImage||image.renderTexture||texture&&!(texture is Texture2D))warnings.Add("vector images or render textures");
                    if(element is UIE.TextElement text){
                        node["text"]=text.text;node["fontSize"]=Finite(s.fontSize,14);node["color"]=V(s.color);
                        node["align"]=(int)s.unityTextAlign;
                        if(s.unityFontStyleAndWeight!=FontStyle.Normal)node["fontStyle"]=(int)s.unityFontStyleAndWeight;
                        if(!text.enableRichText)node["plain"]=true;
                    }
                    if(element is UIE.BaseSlider<float> slider){
                        node["value"]=slider.value;node["low"]=slider.lowValue;node["high"]=slider.highValue;
                        node["pageSize"]=slider.pageSize;node["vertical"]=slider.direction==UIE.SliderDirection.Vertical;
                    }else if(element is UIE.SliderInt sliderInt){
                        node["value"]=sliderInt.value;node["low"]=sliderInt.lowValue;node["high"]=sliderInt.highValue;
                        node["pageSize"]=sliderInt.pageSize;node["vertical"]=sliderInt.direction==UIE.SliderDirection.Vertical;
                    }else if(element is UIE.Toggle toggle){node["value"]=toggle.value?1:0;node["text"]=toggle.text;}
                    else if(element is UIE.DropdownField drop){
                        node["choices"]=new JArray(drop.choices);node["value"]=drop.value;node["index"]=drop.index;
                    }
#if UNITY_6000_7_OR_NEWER
                    if(element is UIE.AbstractBaseField fieldRoot){
                        node["label"]=fieldRoot.label;
                        if(fieldRoot.showMixedValue)node["mixed"]=true;
                        var label=fieldRoot.labelElement;
                        if(label!=null){
                            node["labelClasses"]=new JArray(label.GetClasses().OrderBy(x=>x,StringComparer.Ordinal));
                            float width=label.layout.width;
                            if(float.IsFinite(width)&&width>0)node["captionWidth"]=width;
                            var caption=label.resolvedStyle;
                            if(float.IsFinite(caption.fontSize)&&caption.fontSize>0)node["captionSize"]=caption.fontSize;
                            if(caption.color.a>0)node["captionColor"]=V(caption.color);
                        }
                    }
#endif
                    if(element is UIE.AbstractProgressBar bar){
                        node["title"]=bar.title;node["value"]=bar.value;
                        node["low"]=bar.lowValue;node["high"]=bar.highValue;
                    }
                    if(element is UIE.ScrollView view){
                        CaptureScroll(view,node);
                        node["mode"]=(int)view.mode;
                        node["scrollOffset"]=V(view.scrollOffset);
                    }
                    switch(element){
                        case UIE.TextField entry:CaptureField(entry,node);break;
                        case UIE.IntegerField entry:CaptureField(entry,node,entry.formatString);break;
                        case UIE.UnsignedIntegerField entry:CaptureField(entry,node,entry.formatString);break;
                        case UIE.LongField entry:CaptureField(entry,node,entry.formatString);break;
                        case UIE.UnsignedLongField entry:CaptureField(entry,node,entry.formatString);break;
                        case UIE.FloatField entry:CaptureField(entry,node,entry.formatString);break;
                        case UIE.DoubleField entry:CaptureField(entry,node,entry.formatString);break;
                        case UIE.ListView viewList:CaptureList(viewList,node,path,warnings);break;
                        case UIE.Scroller scroller:
                            data["scrollers"]=true;
                            node["low"]=scroller.lowValue;node["high"]=scroller.highValue;
                            node["value"]=scroller.value;node["directionAxis"]=(int)scroller.direction;
                            break;
                        case UIE.TreeView _:warnings.Add(element.GetType().Name);break;
                    }
                    if(element.GetType().Assembly!=typeof(UIE.VisualElement).Assembly)warnings.Add("custom "+element.GetType().Name);
                    var children=new JArray();
                    // The public content container excludes Unity's generated
                    // control chrome. Portable Selectables own that chrome.
                    if(node["entry"]==null&&node["list"]==null&&element is not UIE.Scroller&&element is not UIE.BaseSlider<float> && element is not UIE.SliderInt &&
                        element is not UIE.Toggle&&element is not UIE.DropdownField&&element is not UIE.AbstractProgressBar)
                        foreach(var child in element.Children().ToArray())children.Add(Element(child,depth+1));
                    if(children.Count>0)node["children"]=children;
                    if(display==UIE.DisplayStyle.None){element.style.display=saved;Measure();}
                    return node;
                }
                var result=Element(root,0);
                if(warnings.Count>0)report.Warn("PS147",path,(source?source.name:"Runtime panel")+" requires visual review for "+string.Join(", ",warnings.OrderBy(v=>v))+".");
                return new JObject{{"width",Finite(root.layout.width,size.x)},{"height",Finite(root.layout.height,size.y)},{"root",result}};
            }finally{
                Object.DestroyImmediate(go);
                Object.DestroyImmediate(settings);
                Object.DestroyImmediate(target);
            }
        }
    }
}
