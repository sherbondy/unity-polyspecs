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
        // Keep inline and resolved values distinct. The inline declaration
        // can be cleared, revealing the rule on the panel's style sheet.
        void CaptureElementMaterial(UIE.VisualElement element,JObject node,string path)
        {
            if(!Standalone)return;
            var inline=element.style.unityMaterial;
            var active=element.resolvedStyle.unityMaterial;
            if(!active.material&&!inline.value.material)return;
            data["panelSurfaces"]=true;
            data["panelMaterials"]=true;
            JObject Definition(UIE.MaterialDefinition value)
            {
                var asset=value.material;
                if(!asset||!asset.shader)return null;
                if(SpriteReference(asset.shader,path))PanelProgram(asset.shader,false,path);
                var result=new JObject{{"asset",Reference(asset,path+"/material")}};
                const BindingFlags flags=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
                var field=typeof(UIE.MaterialDefinition).GetField("propertyValues",flags);
                if(field==null)throw new NotSupportedException("Inspect the UI Toolkit material property layout.");
                if(field.GetValue(value) is System.Collections.IEnumerable properties){
                    var rows=new JArray();
                    foreach(var property in properties){
                        object Read(string key)=>property.GetType().GetField(key,flags).GetValue(property);
                        var name=(string)Read("name");
                        int kind=Convert.ToInt32(Read("type"));
                        if(kind<0||kind>3)throw new NotSupportedException("Unknown UI Toolkit material property "+name);
                        var packed=(Vector4)Read("packedValue");
                        JToken contents=kind==3?Reference((Texture)Read("textureValue"),path+"/"+name):
                            new JArray(packed.x,packed.y,packed.z,packed.w);
                        rows.Add(new JArray(name,kind,contents));
                    }
                    if(rows.Count>0)result["values"]=rows;
                }
                return result;
            }
            if(inline.keyword==UIE.StyleKeyword.Undefined&&inline.value.material)
                node["inlineMaterial"]=Definition(inline.value);
            else if(active.material)node["unityMaterial"]=Definition(active);
        }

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
                if(typeof(UnityEngine.UIElements.VisualElement).GetMethod("GetClassNames",Type.EmptyTypes)!=null)
                    data["toolkit"]["uniqueNames"]=true;
#if UNITY_6000_7_OR_NEWER
                data["toolkit"]["styleVersion"]=67;
#endif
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
        // Resolved style reports pixels even for auto measurements. Keep
        // this distinction when a runtime ListView binds a different row,
        // reveals hidden children or changes the available content width.
        static readonly FieldInfo StyleLayout=typeof(UIE.VisualElement).GetField("m_LayoutNode",StyleMembers);
        static readonly PropertyInfo[] StyleDimensions=new[]{"Width","Height"}.Select(name=>
            StyleLayout?.FieldType.GetProperty(name,StyleMembers)).ToArray();
        static readonly PropertyInfo[] StyleEdges=new[]{"Left","Top","Right","Bottom"}.Select(name=>
            StyleLayout?.FieldType.GetProperty(name,StyleMembers)).ToArray();
        static void CaptureSizing(UIE.VisualElement element,JObject node)
        {
            if(StyleDimensions.Any(p=>p==null||p.PropertyType!=typeof(UIE.Length)))return;
            var layout=StyleLayout.GetValue(element);
            int auto=0;
            for(int i=0;i<2;i++)
                if(((UIE.Length)StyleDimensions[i].GetValue(layout)).IsAuto())auto|=1<<i;
            node["auto"]=auto;
            // A detached template can be measured at zero size. Preserve
            // proportional anchors for the actual parent of each clone.
            if(element.resolvedStyle.position!=UIE.Position.Absolute){
                // Relative insets have already shifted the measured flex
                // position. Retain that contribution for live USS changes.
                var area=element.hierarchy.parent?.contentRect??default;
                float Offset(int k,float span){
                    for(int j=k;j<4;j+=2){
                        if(!(StyleEdges[j]?.GetValue(layout) is UIE.Length length)||
                           length.IsAuto()||length.IsNone()||!float.IsFinite(length.value))continue;
                        var amount=length.unit==UIE.LengthUnit.Percent?length.value*span*.01f:length.value;
                        return float.IsFinite(amount)?(j==k?amount:-amount):0;
                    }
                    return 0;
                }
                float x=Offset(0,area.width),y=Offset(1,area.height);
                if(x!=0||y!=0)node["relativeOffset"]=new JArray(x,y);
                return;
            }
            JObject anchors=null;
            void Capture(PropertyInfo p){
                if(p?.GetValue(layout) is not UIE.Length v||v.IsAuto()||v.IsNone()||!float.IsFinite(v.value))return;
                var key=char.ToLowerInvariant(p.Name[0])+p.Name.Substring(1);
                bool percent=v.unit==UIE.LengthUnit.Percent;
                // Measured width and height already include pixel dimensions.
                // Opposing pixel edges must survive a change in parent size.
                if(!percent&&(key=="width"||key=="height"))return;
                anchors??=new JObject();
                anchors[key]=percent?new JObject{{"unit",1},{"value",v.value}}:new JValue(v.value);
            }
            foreach(var p in StyleDimensions)Capture(p);
            foreach(var p in StyleEdges)Capture(p);
            if(anchors!=null)node["anchors"]=anchors;
        }
        // Keep authored units for backgrounds that need to reflow. The
        // generated layout can change size when a player resizes its panel.
        // Keep inline values apart from the sheet cascade. The render path
        // consumes the same rows as a runtime write through IStyle.
#if UNITY_6000_7_OR_NEWER
        static readonly FieldInfo FilterUnit=typeof(UIE.FilterParameter).GetField("m_Unit",BindingFlags.Instance|BindingFlags.NonPublic);
        static JArray FilterArgument(UIE.FilterParameter p)
        {
            var unit=FilterUnit==null?0:Convert.ToInt32(FilterUnit.GetValue(p));
            if(p.type==UIE.FilterParameterType.Color)return new JArray(1,V(p.colorValue),unit);
            if(float.IsFinite(p.floatValue))return new JArray(0,p.floatValue,unit);
            throw new NotSupportedException("UI filter parameters must be finite.");
        }
        // Unity's initial value for an omitted argument need not be the
        // neutral value used when interpolating a transition from none.
        // Capture the installed version's declarations without its materials.
        static JObject FilterDefinitions()
        {
            var table=new JObject();
            const BindingFlags members=BindingFlags.Public|BindingFlags.NonPublic;
            var def=typeof(UIE.FilterFunction).Assembly.GetType("UnityEngine.UIElements.FilterFunctionDefinitionUtils",true);
            var get=def.GetMethod("GetBuiltinDefinition",members|BindingFlags.Static,null,new[]{typeof(UIE.FilterFunctionType)},null);
            var field=typeof(UIE.FilterParameterDeclaration).GetField("defaultValue",members|BindingFlags.Instance);
            if(get==null||field==null)throw new NotSupportedException("Unsupported UI Toolkit filter declaration format.");
            for(var i=(int)UIE.FilterFunctionType.Tint;i<=(int)UIE.FilterFunctionType.DropShadow;i++){
                var filter=(UIE.FilterFunctionDefinition)get.Invoke(null,new object[]{(UIE.FilterFunctionType)i});
                if(!filter)throw new NotSupportedException("Missing UI Toolkit filter definition for "+(UIE.FilterFunctionType)i);
                var parameters=new JArray();
                foreach(var p in filter.parameters)
                    parameters.Add(new JArray(p.name,FilterArgument(p.interpolationDefaultValue),
                        FilterArgument((UIE.FilterParameter)field.GetValue(p))));
                table[i.ToString()]=new JArray(filter.filterName,parameters);
            }
            return table;
        }
        void CaptureFilters(UIE.VisualElement element,JObject node,string path)
        {
            JArray Rows(IEnumerable<UIE.FilterFunction> filters)
            {
                var rows=new JArray();
                if(filters==null)return rows;
                foreach(var f in filters){
                    var inputs=new JArray();
                    for(var i=0;i<f.parameterCount;i++)inputs.Add(FilterArgument(f.GetParameter(i)));
                    var definition=f.customDefinition?Reference(f.customDefinition,path+"/filter"):JValue.CreateNull();
                    rows.Add(new JArray((int)f.type,inputs,definition));
                }
                return rows;
            }
            void Record(string key,UIE.StyleList<UIE.FilterFunction> inline,IEnumerable<UIE.FilterFunction> resolved)
            {
                if(inline.keyword!=UIE.StyleKeyword.Null){
                    node[key+"Inline"]=inline.keyword==UIE.StyleKeyword.Undefined?
                        (JToken)Rows(inline.value):new JObject{{"keyword",(int)inline.keyword}};
                    data["panelFilters"]=true;
                    return;
                }
                var list=Rows(resolved);
                if(list.Count==0)return;
                node[key]=list;
                data["panelFilters"]=true;
            }
            Record("filter",element.style.filter,element.resolvedStyle.filter);
            Record("backdropFilter",element.style.backdropFilter,element.resolvedStyle.backdropFilter);
        }
#endif

        void CaptureBackground(UIE.VisualElement e,JObject node)
        {
            if(!string.IsNullOrEmpty(e.viewDataKey))node["viewKey"]=e.viewDataKey;
            if(e.languageDirection!=UIE.LanguageDirection.Inherit)node["languageDirection"]=(int)e.languageDirection;
#if UNITY_6000_7_OR_NEWER
            var s=e.resolvedStyle;
            float ratio=s.aspectRatio.value;
            if(float.IsFinite(ratio)&&ratio>0)node["aspectRatio"]=ratio;
            var x=s.backgroundPositionX;
            var y=s.backgroundPositionY;
            var repeat=s.backgroundRepeat;
            var dim=s.backgroundSize;
            if(x.keyword==UIE.BackgroundPositionKeyword.Center&&y.keyword==UIE.BackgroundPositionKeyword.Center&&
                x.offset.value==0&&y.offset.value==0&&repeat.x==UIE.Repeat.NoRepeat&&repeat.y==UIE.Repeat.NoRepeat&&
                s.unitySliceType==UIE.SliceType.Sliced&&dim.sizeType==UIE.BackgroundSizeType.Length&&
                dim.x==UIE.Length.Percent(100)&&dim.y==UIE.Length.Percent(100))return;
            data["panelBackgrounds"]=true;
            static JObject Length(UIE.Length n)=>new JObject{
                {"value",n.value},{"unit",n.IsAuto()?2:n.IsNone()?3:(int)n.unit}
            };
            node["backgroundPositionX"]=new JArray((int)x.keyword,Length(x.offset));
            node["backgroundPositionY"]=new JArray((int)y.keyword,Length(y.offset));
            node["backgroundRepeat"]=new JArray((int)repeat.x,(int)repeat.y);
            node["backgroundSize"]=new JArray((int)dim.sizeType,Length(dim.x),Length(dim.y));
            if(s.unitySliceType!=UIE.SliceType.Sliced)node["unitySliceType"]=(int)s.unitySliceType;
#endif
        }

        static JObject OverlayScroller(UIE.Scroller bar,bool vertical)
        {
            var style=bar.resolvedStyle;
            if(style.position!=UIE.Position.Absolute)return null;
            // A hidden scroller has a zero layout until binding creates an
            // overflow. Read its style lengths, including percentage insets.
            var layout=StyleLayout?.GetValue(bar);
            JToken Metric(string name,float fallback)
            {
                var value=layout?.GetType().GetProperty(name,StyleMembers)?.GetValue(layout);
                if(value is UIE.Length l&&!l.IsAuto()&&!l.IsNone()&&float.IsFinite(l.value)){
                    if(l.unit==UIE.LengthUnit.Percent)return new JObject{{"value",l.value},{"unit",1}};
                    return l.value;
                }
                return float.IsFinite(fallback)?fallback:0;
            }
            return new JObject{
                {"start",Metric(vertical?"Top":"Left",vertical?style.top:style.left)},
                {"end",Metric(vertical?"Bottom":"Right",vertical?style.bottom:style.right)},
                {"offset",Metric(vertical?"Right":"Bottom",vertical?style.right:style.bottom)},
                {"breadth",Metric(vertical?"Width":"Height",vertical?style.width:style.height)}
            };
        }
        void CaptureScroll(UIE.ScrollView view,JObject node)
        {
            data["scrollers"]=true;
            if(view==null)return;
            node["scroll"]=new JObject{
                {"overlays",new JArray(OverlayScroller(view.horizontalScroller,false),OverlayScroller(view.verticalScroller,true))},
                {"horizontalScrollerVisibility",(int)view.horizontalScrollerVisibility},
                {"verticalScrollerVisibility",(int)view.verticalScrollerVisibility},
                {"verticalPageSize",view.verticalPageSize},{"horizontalPageSize",view.horizontalPageSize},
                {"touchScrollBehavior",(int)view.touchScrollBehavior},
                {"nestedInteractionKind",(int)view.nestedInteractionKind},
                {"elasticAnimationIntervalMs",view.elasticAnimationIntervalMs},
#if UNITY_6000_7_OR_NEWER
                {"touchScrollDirection",(int)view.touchScrollDirection},
#endif
                {"mouseWheelScrollSize",view.mouseWheelScrollSize},
                {"inlineWheel",typeof(UIE.ScrollView).GetField("m_MouseWheelScrollSizeIsInline",StyleMembers)?.GetValue(view) as bool?
                    ??view.mouseWheelScrollSize!=18f},
                {"scrollDecelerationRate",view.scrollDecelerationRate},{"elasticity",view.elasticity}
            };
        }
        void CaptureColumns(UIE.Columns columns,UIE.SortColumnDescriptions sorting,UIE.ColumnSortingMode mode,
            JObject node,string path,HashSet<string> warnings)
        {
            static JArray Measure(UIE.Length size)=>new JArray(size.value,(int)size.unit);
            data["columns"]=true;
            node["sortingMode"]=(int)mode;
            var values=new JArray();
            var sort=new JArray();
            foreach(var col in columns){
                string at=path+"/columns["+values.Count+"]";
                var item=new JObject{
                    {"name",col.name},{"title",col.title},{"visible",col.visible},
                    {"width",Measure(col.width)},{"minWidth",Measure(col.minWidth)},{"maxWidth",Measure(col.maxWidth)},
                    {"stretchable",col.stretchable},{"sortable",col.sortable},{"optional",col.optional},
                    {"resizable",col.resizable},{"bindingPath",col.bindingPath}
                };
                if(col.cellTemplate)item["cellTemplate"]=Reference(col.cellTemplate,at+"/cellTemplate");
                if(col.headerTemplate)item["headerTemplate"]=Reference(col.headerTemplate,at+"/headerTemplate");
                var icon=col.icon;
                if(icon.sprite)item["icon"]=Reference(icon.sprite,at+"/icon");
                else if(icon.texture)item["icon"]=Reference(icon.texture,at+"/icon");
                else if(icon.vectorImage)item["icon"]=ScriptableReference(icon.vectorImage,at+"/icon");
                else if(icon.renderTexture)item["icon"]=Reference(icon.renderTexture,at+"/icon");
                if(!icon.gradient.IsEmpty())warnings.Add("Column header gradient icons");
                values.Add(item);
            }
            foreach(var desc in sorting){
                var key=String.IsNullOrEmpty(desc.columnName)?new JValue(desc.columnIndex):new JValue(desc.columnName);
                sort.Add(new JArray(key,(int)desc.direction));
            }
            node["columns"]=new JObject{
                {"values",values},{"sort",sort},{"primaryColumnName",columns.primaryColumnName},
                {"stretchMode",(int)columns.stretchMode},{"reorderable",columns.reorderable},
                {"resizable",columns.resizable},{"resizePreview",columns.resizePreview}
            };
        }
        void CaptureList(UIE.BaseListView list,JObject node,string path,HashSet<string> warnings)
        {
            EnableLists();
            var scroll=UIE.UQueryExtensions.Q<UIE.ScrollView>(list);
            CaptureScroll(scroll,node);
            var options=new JObject{
                {"fixedItemHeight",list.fixedItemHeight},{"selectionType",(int)list.selectionType},
                {"showAlternatingRowBackgrounds",(int)list.showAlternatingRowBackgrounds},
                {"showBorder",list.showBorder},{"virtualizationMethod",(int)list.virtualizationMethod},
                {"showFoldoutHeader",list.showFoldoutHeader},{"showBoundCollectionSize",list.showBoundCollectionSize},
                {"headerTitle",list.headerTitle},{"showAddRemoveFooter",list.showAddRemoveFooter},
                {"allowAdd",list.allowAdd},{"allowRemove",list.allowRemove},
                {"bindingSourceSelectionMode",(int)list.bindingSourceSelectionMode}
            };
            if(scroll?.contentContainer!=null){
                var spacing=scroll.contentContainer.resolvedStyle;
                if(spacing.paddingLeft!=0||spacing.paddingRight!=0)
                    options["inset"]=new JArray(spacing.paddingLeft,spacing.paddingRight);
            }
            if(list is UIE.ListView simple&&simple.itemTemplate)options["template"]=Reference(simple.itemTemplate,path+"/itemTemplate");
            if(list is UIE.MultiColumnListView table)
                CaptureColumns(table.columns,table.sortColumnDescriptions,table.sortingMode,node,path,warnings);
            if(list.showFoldoutHeader)EnablePanelFields();
            if(list.reorderable)data["listDrag"]=true;
            options["reorderable"]=list.reorderable;
            options["reorderMode"]=(int)list.reorderMode;
            options["horizontalScrollingEnabled"]=list.horizontalScrollingEnabled;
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
                {"doubleClickSelectsWord",selection.doubleClickSelectsWord},{"tripleClickSelectsLine",selection.tripleClickSelectsLine},
                {"hideSoftKeyboard",edit.hideSoftKeyboard},{"emojiFallbackSupport",field.emojiFallbackSupport},
                {"isSelectable",selection.isSelectable},{"placeholder",edit.placeholder??""},
                {"hidePlaceholderOnFocus",edit.hidePlaceholderOnFocus},{"keyboardType",(int)field.keyboardType},
                {"hideMobileInput",field.hideMobileInput},{"autoCorrection",field.autoCorrection},
                {"multiline",(object)field is UIE.TextField text&&text.multiline}
            };
            if(field.verticalScrollerVisibility!=UIE.ScrollerVisibility.Hidden){
                options["verticalScrollerVisibility"]=(int)field.verticalScrollerVisibility;
                data["scrollers"]=true;
            }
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
                CapturePanelText(body,node);
                node["whiteSpace"]=(int)resolved.whiteSpace;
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
        bool CapturePanelInput(Component component,JObject node,string path)
        {
            if(component.GetType().FullName!="UnityEngine.UIElements.PanelInputConfiguration")return false;
            if(!Standalone)return true;
            using var so=new SerializedObject(component);
            var settings=so.FindProperty("m_Settings");
            if(settings==null)return true;
            var input=new JObject{
                {"active",!(component is Behaviour behaviour)||behaviour.enabled},
                {"enabled",settings.FindPropertyRelative("m_ProcessWorldSpaceInput")?.boolValue??true},
                {"main",settings.FindPropertyRelative("m_DefaultEventCameraIsMainCamera")?.boolValue??true},
                {"create",settings.FindPropertyRelative("m_AutoCreatePanelComponents")?.boolValue??true},
                {"redirection",settings.FindPropertyRelative("m_PanelInputRedirection")?.intValue??0},
                {"layers",settings.FindPropertyRelative("m_InteractionLayers")?.intValue??-1}
            };
            float distance=settings.FindPropertyRelative("m_MaxInteractionDistance")?.floatValue??float.PositiveInfinity;
            if(float.IsFinite(distance))input["range"]=Mathf.Max(0,distance);
            if(settings.FindPropertyRelative("m_DefaultEventCameraIsMainCamera")?.boolValue==false||
               settings.FindPropertyRelative("m_EventCameras")?.arraySize>0)
                report.Warn("PS162",path,"World-space UI uses the main Lens camera and tracked pointers. Check custom event cameras.");
            var cameras=settings.FindPropertyRelative("m_EventCameras");
            if(cameras!=null&&cameras.arraySize>0){
                var entries=new JArray();
                for(int i=0;i<cameras.arraySize;++i)
                    entries.Add(Reference(cameras.GetArrayElementAtIndex(i).objectReferenceValue,path));
                input["cameras"]=entries;
            }
            node["panelConfiguration"]=input;
            data["panelWorld"]=true;
            return true;
        }
        internal static bool UsesPanelCollider(GameObject owner)
        {
            UIE.PanelSettings panel=owner.TryGetComponent<UIE.UIDocument>(out var doc)?doc.panelSettings:null;
#if UNITY_6000_7_OR_NEWER
            if(!panel&&owner.TryGetComponent<UIE.PanelRenderer>(out var renderer))panel=renderer.panelSettings;
#endif
            if(!panel)return false;
            using var settings=new SerializedObject(panel);
            return settings.FindProperty("m_RenderMode")?.intValue==1&&
                (settings.FindProperty("m_ColliderUpdateMode")?.intValue is 0 or 2);
        }
#if UNITY_6000_7_OR_NEWER
        static JObject AuthorPath(UIE.AuthoringIdPath p)=>new JObject{
            {"$type","UIElements.AuthoringIdPath"},{"$struct",true},{"ids",new JArray(p.path.ToArray())}
        };
        void CapturePanelRenderer(JObject n,UIE.PanelRenderer renderer,string path)
        {
            n["kind"]="UIElements.PanelRenderer";
            if(!Standalone){
                report.Warn("PS146",path,"Use a standalone export to render a UI Toolkit panel.");
                return;
            }
            Toolkit()["authoring"]=true;
            data["styleSheets"]=true;
            CapturePanel(n,renderer,path,renderer.enabled,renderer.sortingOrder,renderer.panelSettings,
                renderer.visualTreeAsset,renderer.parentUI);
            var entry=(JObject)n["document"];
            entry["renderer"]=true;
            entry["pivotReferenceSize"]=(int)renderer.pivotReferenceSize;
            entry["position"]=(int)renderer.position;
            entry["screenSpaceOffset"]=V(renderer.screenSpaceOffset);
            entry["trackScreenSpacePosition"]=renderer.trackScreenSpacePosition;
            entry["generateAccessibilityHierarchy"]=renderer.generateAccessibilityHierarchy;
            if(renderer.parentUI)entry["parentUI"]=Reference(renderer.parentUI,path);
            if(renderer.trackScreenSpacePosition||renderer.parentUI)
                report.Warn("PS162",path,"Check placement for nested or camera-tracked panels. The standalone layout uses the exported panel bounds.");
        }
        // Unity exposes TryGetChild but no key enumerator. Read only the
        // authoring IDs from the temporary table. Resolve each child via
        // Unity and keep its entire path, including template instances.
        static Dictionary<UIE.VisualElement,int[]> AuthoredElements(UIE.VisualTreeAsset asset,UIE.VisualElement target)
        {
            asset.CloneTree(target,out var table);
            using(table){
                var index=new Dictionary<UIE.VisualElement,int[]>{{target,new[]{0}}};
                var field=typeof(UIE.VisualElementAssetReferenceTable.DocumentNode).GetField("m_Children",
                    BindingFlags.NonPublic|BindingFlags.Instance);
                void Document(UIE.VisualElementAssetReferenceTable.DocumentNode node,int[] prefix)
                {
                    if(prefix.Length>64)throw new NotSupportedException("Split deeply nested UXML templates.");
                    if(!(field?.GetValue(node) is System.Collections.IDictionary children))
                        throw new NotSupportedException("Cannot read this Editor's UI Toolkit reference table. Check the targeted Unity version.");
                    foreach(int key in children.Keys){
                        if(!node.TryGetChild(key,out var child)||child.visualElement==null)continue;
                        var ids=new int[prefix.Length+1];
                        Array.Copy(prefix,ids,prefix.Length);
                        ids[prefix.Length]=key;
                        index[child.visualElement]=ids;
                        if(child is UIE.VisualElementAssetReferenceTable.DocumentNode inner)Document(inner,ids);
                    }
                }
                Document(table.root,Array.Empty<int>());
                return index;
            }
        }
#endif
        void CaptureDocument(JObject n,UIE.UIDocument doc,string path)
        {
            if(!Standalone){
                report.Warn("PS146",path,"UIDocument requires a standalone UI Toolkit export. The object preview does not capture panel pixels.");
                return;
            }
            CapturePanel(n,doc,path,doc.enabled,doc.sortingOrder,doc.panelSettings,doc.visualTreeAsset,doc.parentUI);
#if UNITY_6000_7_OR_NEWER
            var entry=(JObject)n["document"];
            entry["position"]=(int)doc.position;
            entry["pivotReferenceSize"]=(int)doc.pivotReferenceSize;
            entry["generateAccessibilityHierarchy"]=doc.generateAccessibilityHierarchy;
            if(entry["space"]==null)
                entry["placement"]=new JObject{{"width",doc.worldSpaceSize.x},{"height",doc.worldSpaceSize.y},
                    {"mode",(int)doc.worldSpaceSizeMode},{"pivot",(int)doc.pivot}};
#endif
        }
        void CapturePanel(JObject n,Component doc,string path,bool enabled,float order,UIE.PanelSettings panel,
            UIE.VisualTreeAsset tree,bool nested)
        {
            Toolkit();
            if(!defaultPanel)defaultPanel=panel;
            var settings=panel?Reference(panel,path):JValue.CreateNull();
            if(tree)documents.Add(tree);
            var entry=new JObject{{"enabled",enabled},{"order",order},{"settings",settings},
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
                    if(so.FindProperty("m_ColliderUpdateMode")?.intValue is 0 or 2){
                        entry["space"]["autoCollider"]=true;
                        entry["space"]["isTrigger"]=so.FindProperty("m_ColliderIsTrigger")?.boolValue??false;
                    }
                    entry["layout"]=PanelLayout(tree,panel,path,null,doc);
                    if(mode==0||nested)
                        report.Warn("PS162",path,"Check dynamic sizing or nested world-space documents. Bounds use the measured layout.");
                }else{
                    // Snap rendered edges and pointer positions on the grid
                    // used to measure the document. Offscreen targets, world
                    // panels and prefab templates cannot size the display.
                    if(Standalone&&options.viewportWidth==0&&enabled&&!nested&&doc.gameObject.activeInHierarchy&&
                       !templates.Contains(doc.transform)&&panel.targetDisplay==0&&
                       panel.referenceResolution.x>0&&panel.referenceResolution.y>0&&
                       ScreenPanelSize(panel,out var screenSize)){
                        int w=screenSize.x;
                        panelViewportWidth=panelViewportWidth==0||panelViewportWidth==w?w:-1;
                    }
                    if(!tree||panel!=defaultPanel)entry["layout"]=PanelLayout(tree,panel,path);
                }
            }
            // This diagnostic concerns the UXML/USS snapshot. A script-only
            // document has no template to flatten or stylesheet to resolve.
            if(tree)report.Warn("PS146",path,"UI Toolkit uses a measured UXML layout. Check font metrics, flex changes, class styles, scrolling and panel placement.");
        }
        // VectorImage can combine gradients, texture fills and solid paths
        // in one indexed mesh. The paint selected by each triangle refers
        // to an atlas rectangle, not to the full range of the texture.
        bool CaptureVectorAtlas(Array values,ushort[] order,Array settings,Texture2D atlas,JObject batch,string path)
        {
            const BindingFlags all=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
            var slot=values.GetType().GetElementType().GetField("settingIndex",all);
            if(slot==null||settings==null||settings.Length==0||settings.Length>65536)return false;
            var descriptor=settings.GetType().GetElementType();
            var rectangle=descriptor.GetField("location",all);
            var shape=descriptor.GetField("gradientType",all);
            var address=descriptor.GetField("addressMode",all);
            var focus=descriptor.GetField("radialFocus",all);
            if(rectangle==null||shape==null||address==null||focus==null)return false;
            var palette=new JArray();
            var used=new Dictionary<int,int>();
            var tags=new int[values.Length];
            foreach(int i in order){
                long n=Convert.ToInt64(slot.GetValue(values.GetValue(i)));
                if(n<0||n>=settings.Length)return false;
                if(!used.TryGetValue((int)n,out var key)){
                    object paint=settings.GetValue((int)n);
                    if(!(rectangle.GetValue(paint) is RectInt r)||r.width<=0||r.height<=0||
                        r.x<0||r.y<0||r.x>atlas.width-r.width||r.y>atlas.height-r.height||
                        !(focus.GetValue(paint) is Vector2 f)||!float.IsFinite(f.x)||!float.IsFinite(f.y))return false;
                    int kind=Convert.ToInt32(shape.GetValue(paint)),mode=Convert.ToInt32(address.GetValue(paint));
                    if(kind<0||kind>1||mode<0||mode>2)return false;
                    key=palette.Count;
                    used.Add((int)n,key);
                    palette.Add(new JArray(r.x,r.y,r.width,r.height,kind,mode,f.x,f.y));
                }
                tags[i]=key;
            }
            // The shader uses a flat setting across a primitive. Keep only
            // the start index of each contiguous range in draw order.
            var ranges=new JArray();
            int last=-1;
            for(int i=0;i<order.Length;i+=3){
                int tag=tags[order[i]];
                if(tag!=tags[order[i+1]]||tag!=tags[order[i+2]])return false;
                if(tag!=last){ranges.Add(i);ranges.Add(tag);last=tag;}
            }
            if(atlas.width>4096||atlas.height>4096){
                report.Error("PS460",path,"Vector image atlas exceeds 4096 pixels per edge. Split the source artwork.");
                return true;
            }
            batch["texture"]=assets.VectorAtlas(atlas);
            batch["paints"]=new JObject{{"width",atlas.width},{"height",atlas.height},{"palette",palette},{"ranges",ranges}};
            return true;
        }

        void CaptureVectorImage(UIE.VectorImage image,JObject fields,string path)
        {
            Toolkit();
            data["painter"]=true;
            // VectorImage keeps its indexed geometry private. Read the
            // serialized fields from the editor that imported this asset.
            const BindingFlags all=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance;
            object Read(string name)=>typeof(UIE.VectorImage).GetField(name,all)?.GetValue(image);
            var size=Read("size") is Vector2 bounds?bounds:Vector2.zero;
            fields["width"]=size.x;
            fields["height"]=size.y;
            var batches=new JArray();
            fields["draws"]=batches;
            if(!(Read("vertices") is Array values)||!(Read("indices") is ushort[] order)){
                if(size.sqrMagnitude>0)report.Error("PS460",path,"The Editor did not expose the vector image geometry for "+image.name+".");
                return;
            }
            if(order.Length==0)return;
            if(values.Length>65535||order.Length%3!=0||order.Length>1048575||order.Any(i=>i>=values.Length)){
                report.Error("PS460",path,"Invalid or oversized VectorImage geometry for "+image.name+".");
                return;
            }
            var item=values.GetType().GetElementType();
            var position=item.GetField("position",all);
            var uv=item.GetField("uv",all);
            var tint=item.GetField("tint",all);
            if(position==null||uv==null||tint==null){
                report.Error("PS460",path,"Unsupported VectorImage vertex layout in "+image.name+".");
                return;
            }
            var packed=new JArray();
            var flags=item.GetField("vertexFlags",all);
            var circle=item.GetField("circle",all);
            var arcs=new JArray();
            foreach(object vertex in values){
                // Unity 6 VectorImageVertex.IsArc. The two circle pairs
                // include the distance field for straight edges and holes.
                if(flags!=null&&(Convert.ToInt32(flags.GetValue(vertex))&8)!=0){
                    if(!(circle?.GetValue(vertex) is Vector4 v)||
                        !float.IsFinite(v.x)||!float.IsFinite(v.y)||!float.IsFinite(v.z)||!float.IsFinite(v.w)){
                        report.Error("PS460",path,"Invalid vector coverage for "+image.name+".");
                        return;
                    }
                    arcs.Add(packed.Count/12);
                    arcs.Add(v.x);arcs.Add(v.y);arcs.Add(v.z);arcs.Add(v.w);
                }
                var p=(Vector3)position.GetValue(vertex);
                var t=(Vector2)uv.GetValue(vertex);
                var c=(Color32)tint.GetValue(vertex);
                packed.Add(p.x);packed.Add(p.y);packed.Add(0);
                packed.Add(0);packed.Add(0);packed.Add(1);
                packed.Add(t.x);packed.Add(t.y);
                packed.Add(c.r/255f);packed.Add(c.g/255f);packed.Add(c.b/255f);packed.Add(c.a/255f);
            }
            var batch=new JObject{{"vertices",packed},{"indices",new JArray(order)}};
            if(arcs.Count!=0)batch["arcs"]=arcs;
            batches.Add(batch);
            if(Read("atlas") is Texture2D atlas&&atlas&&!CaptureVectorAtlas(values,order,Read("settings") as Array,atlas,batch,path))
                report.Warn("PS461",path,"Vector image "+image.name+" has unmapped paint settings. Check the atlas rectangles and triangle indices. Preview uses the vertex colors.");
        }
        bool ToolkitAsset(ScriptableObject asset,JObject fields,string path)
        {
            if(CapturePanelFont(asset,fields,path))return true;
#if UNITY_6000_7_OR_NEWER
            if(asset is UIE.FilterFunctionDefinition definition){
                CaptureFilterPrograms(definition,path);
                scripts.Register(asset.GetType());
                fields.Merge(CaptureFields(asset,typeof(ScriptableObject),path));
                data["panelFilters"]=true;
                return true;
            }
#endif
            if(asset is UIE.VectorImage vector){
                CaptureVectorImage(vector,fields,path);
                return true;
            }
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
#if UNITY_6000_7_OR_NEWER
                fields["extraVertexChannels"]=(int)panel.extraVertexChannels;
                fields["renderMode"]=(int)panel.renderMode;
                if(panel.themeStyleSheet&&AssetDatabase.GetAssetPath(panel.themeStyleSheet).EndsWith(".tss",StringComparison.OrdinalIgnoreCase))
                    fields["themeStyleSheet"]=Reference(panel.themeStyleSheet,path);
#endif
                using var settings=new SerializedObject(panel);
                fields["pixelsPerUnit"]=settings.FindProperty("m_PixelsPerUnit")?.floatValue??100;
                fields["colliderUpdateMode"]=settings.FindProperty("m_ColliderUpdateMode")?.intValue??1;
                fields["colliderIsTrigger"]=settings.FindProperty("m_ColliderIsTrigger")?.boolValue??false;
                fields["resolution"]=V(panel.referenceResolution);
                fields["scaleMode"]=(int)panel.scaleMode;
                fields["screenMatchMode"]=(int)panel.screenMatchMode;
                fields["scale"]=panel.scale;
                fields["referenceDpi"]=panel.referenceDpi;
                fields["fallbackDpi"]=panel.fallbackDpi;
                fields["referenceSpritePixelsPerUnit"]=panel.referenceSpritePixelsPerUnit;
                fields["targetDisplay"]=panel.targetDisplay;
                fields["clearColor"]=panel.clearColor;
                fields["colorClearValue"]=V(panel.colorClearValue);
                fields["clearDepthStencil"]=panel.clearDepthStencil;
                fields["depthClearValue"]=panel.depthClearValue;
                if(Standalone){
                    data["panelViews"]=true;
                    if(panel.targetTexture){
                        if(panel.targetTexture.dimension!=UnityEngine.Rendering.TextureDimension.Tex2D)
                            throw new NotSupportedException("Use a 2D RenderTexture for the UI Toolkit panel target.");
                        fields["targetTexture"]=Reference(panel.targetTexture,path);
                        data["hasDisplay"]=true;
                        if(data["targets"]==null)data["targets"]=TargetProfile();
                    }
                }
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
#if UNITY_6000_7_OR_NEWER
        readonly HashSet<UnityEngine.TextCore.Text.FontAsset> staticPanelFonts=new HashSet<UnityEngine.TextCore.Text.FontAsset>();
        // Resolve inherited USS before asking Unity to shape text. The
        // Advanced Text Generator cannot use static atlas assets. Change
        // only the transient measurement tree, never the author's document
        // or font asset. Respect explicitly selected Standard generators.
        void ResolvePanelFonts(UIE.IPanel panel,UIE.VisualElement root,string path)
        {
            var apply=panel.GetType().GetMethod("ApplyStyles",BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic,
                null,Type.EmptyTypes,null);
            if(apply==null)return;
            apply.Invoke(panel,null);
            var affected=new List<UIE.TextElement>();
            var pending=new Stack<UIE.VisualElement>();
            pending.Push(root);
            while(pending.Count>0){
                var element=pending.Pop();
                if(element is UIE.TextElement text){
                    var style=text.resolvedStyle;
                    var font=style.unityFontDefinition.fontAsset;
                    if(style.unityTextGenerator==TextGeneratorType.Advanced&&font&&
                        LegacySceneSettings.StaticFont(font)){
                        affected.Add(text);
                        if(staticPanelFonts.Add(font))report.Warn("PS195",path,
                            "Unity cannot shape static font '"+font.name+"' with the Advanced Text Generator. "+
                            "PolySpecs measured this text with the Standard generator. Compare wrapping and baseline in Preview.");
                    }
                }
                var children=element.hierarchy;
                for(int i=children.childCount-1;i>=0;i--)pending.Push(children[i]);
            }
            foreach(var text in affected)text.style.unityTextGenerator=TextGeneratorType.Standard;
        }
#endif
        bool ScreenPanelSize(UIE.PanelSettings settings,out Vector2Int size)
        {
            size=default;
            bool explicitWidth=Standalone&&options.viewportWidth>0;
            if(volume||settings.targetTexture||!explicitWidth&&settings.scaleMode!=UIE.PanelScaleMode.ScaleWithScreenSize)
                return false;
            var view=sceneCameras.Values.FirstOrDefault(cam=>cam&&!cam.targetTexture);
            if(!options.gameView&&(!view||!view.orthographic&&
               !(view.TryGetComponent<PolyScreen>(out var screen)&&screen.isActiveAndEnabled)))return false;
            float aspect=ScreenAspect(view);
            if(!float.IsFinite(aspect)||aspect<=0)return false;
            // Retain the intended aspect if a dimension would hit the
            // measurement texture limit.
            int width=explicitWidth?options.viewportWidth:settings.referenceResolution.x;
            if(width<=0)width=1080;
            size.x=Mathf.Clamp(width,64,Mathf.Max(64,Mathf.Min(4096,Mathf.FloorToInt(aspect*4096))));
            size.y=Mathf.Clamp(Mathf.RoundToInt(size.x/aspect),64,4096);
            return true;
        }
        // Ask Unity's own style and layout system to resolve templates, class
        // selectors, inherited values, image assets and flex geometry. The
        // transient panel never shares a render target with the authored panel.
        JObject PanelLayout(UIE.VisualTreeAsset source,UIE.PanelSettings original,string path,List<UIE.StyleSheet> inherited=null,Component world=null)
        {
            var settings=original?Object.Instantiate(original):ScriptableObject.CreateInstance<UIE.PanelSettings>();
            settings.hideFlags=HideFlags.HideAndDontSave;
            var size=!world&&settings.targetTexture?
                new Vector2Int(settings.targetTexture.width,settings.targetTexture.height):settings.referenceResolution;
            if(!original||size.x<=0||size.y<=0)size=new Vector2Int(1080,720);
            if(!world&&ScreenPanelSize(settings,out var screenSize))size=screenSize;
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
                Dictionary<UIE.VisualElement,int[]> authored=null;
                bool retainIds=false;
#if UNITY_6000_7_OR_NEWER
                retainIds=source&&(bool?)data["toolkit"]?["authoring"]==true;
#endif
                if(inherited==null&&!retainIds)doc.visualTreeAsset=source;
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
                    root=retainIds?new UIE.TemplateContainer():source.Instantiate();
#if UNITY_6000_7_OR_NEWER
                    if(retainIds)authored=AuthoredElements(source,root);
#endif
                    frame.Add(root);
                }else{
#if UNITY_6000_7_OR_NEWER
                    if(retainIds)authored=AuthoredElements(source,root);
#endif
                    var sheets=new List<UIE.StyleSheet>();
                    for(int i=0;i<root.styleSheets.count;i++)sheets.Add(root.styleSheets[i]);
                    if(source)themes[source]=sheets;
                }
                // Measuring a hidden template requires making it visible.
                // Keep that temporary pass from running the application's
                // own geometry handlers and saving their changes as defaults.
                // The runtime creates a fresh instance with all handlers.
                // Leave the built-in layout callbacks on controls intact.
                var scan=new Stack<UIE.VisualElement>();
                scan.Push(root);
                while(scan.Count>0){
                    var item=scan.Pop();
                    var type=item.GetType();
                    if(type.Assembly!=typeof(UIE.VisualElement).Assembly){
                        while(type.Assembly!=typeof(UIE.VisualElement).Assembly)type=type.BaseType;
                        if(type==typeof(UIE.VisualElement))
                            item.RegisterCallback<UIE.GeometryChangedEvent>(e=>e.StopImmediatePropagation(),
                                UIE.TrickleDown.TrickleDown);
                    }
                    var children=item.hierarchy;
                    for(int i=children.childCount-1;i>=0;i--)scan.Push(children[i]);
                }
                var layout=panel?.GetType().GetMethod("ValidateLayout",BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic,
                    null,Type.EmptyTypes,null);
                if(layout==null)throw new NotSupportedException("This Unity version cannot measure UI Toolkit panels.");
#if UNITY_6000_7_OR_NEWER
                ResolvePanelFonts(panel,root,path);
#endif
                void Measure()=>layout.Invoke(panel,null);
                Measure();
                int count=0;
                var warnings=new HashSet<string>();
                float Finite(float value,float fallback=0)=>float.IsFinite(value)?value:fallback;
                var visibility=new List<(UIE.VisualElement element,JObject node,int depth,
                    UIE.Visibility value,UIE.StyleEnum<UIE.Visibility> original)>();
                JObject Element(UIE.VisualElement element,int depth,bool inheritedControl=false)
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
                    if(authored!=null&&authored.TryGetValue(element,out var ids))node["authoringPath"]=new JArray(ids);
                    RecordStyles(element,node);
                    CaptureSizing(element,node);
#if UNITY_6000_7_OR_NEWER
                    CaptureGrid(element,node);
                    CaptureBackground(element,node);
#if UNITY_6000_7_OR_NEWER
                    CaptureFilters(element,node,path);
#endif
#endif
                    if(element is UIE.TextElement){
                        node["whiteSpace"]=(int)s.whiteSpace;
                        if(s.unityTextOutlineWidth>0){
                            panelTextEffects=true;
                            node["unityTextOutlineWidth"]=s.unityTextOutlineWidth;
                            node["unityTextOutlineColor"]=V(s.unityTextOutlineColor);
                        }
                        var shadow=s.textShadow;
                        if(shadow.color.a>0){
                            node["textShadow"]=new JObject{{"offset",V(shadow.offset)},{"color",V(shadow.color)},{"blurRadius",shadow.blurRadius}};
                            panelTextEffects=true;
                        }
                    }
                    void Metric(string name,float val){if(float.IsFinite(val)&&val>0)node[name]=val;}
                    void Ink(string name,Color c){if(c.a>0)node[name]=V(c);}
#if UNITY_6000_7_OR_NEWER
                    Metric("rowGap",s.rowGap);
                    Metric("columnGap",s.columnGap);
#endif
                    Metric("borderTopWidth",s.borderTopWidth);
                    Metric("borderRightWidth",s.borderRightWidth);
                    Metric("borderBottomWidth",s.borderBottomWidth);
                    Metric("borderLeftWidth",s.borderLeftWidth);
                    Metric("borderTopLeftRadius",s.borderTopLeftRadius);
                    Metric("borderTopRightRadius",s.borderTopRightRadius);
                    Metric("borderBottomRightRadius",s.borderBottomRightRadius);
                    Metric("borderBottomLeftRadius",s.borderBottomLeftRadius);
                    Ink("borderTopColor",s.borderTopColor);
                    Ink("borderRightColor",s.borderRightColor);
                    Ink("borderBottomColor",s.borderBottomColor);
                    Ink("borderLeftColor",s.borderLeftColor);
                    CapturePanelBindings(element,node,path,warnings);
                    visibility.Add((element,node,depth,s.visibility,element.style.visibility));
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
                    if(element.focusable!=(element is UIE.Button or UIE.Toggle or UIE.Slider or UIE.SliderInt or UIE.MinMaxSlider or UIE.DropdownField or UIE.EnumField or UIE.TextField))
                        node["focusable"]=element.focusable;
                    if(element.usageHints!=UIE.UsageHints.None)node["usageHints"]=(int)element.usageHints;
                    if(!element.enabledSelf)node["enabled"]=false;
                    if(element.pickingMode==UIE.PickingMode.Ignore)node["ignore"]=true;
                    if(s.alignSelf!=UIE.Align.Auto)node["self"]=(int)s.alignSelf;
                    if(s.flexShrink!=1)node["shrink"]=Finite(s.flexShrink);
                    void Limit(string key,UIE.StyleFloat value)
                    {
                        if(value.keyword==UIE.StyleKeyword.Undefined&&float.IsFinite(value.value))node[key]=value.value;
                    }
                    Limit("minWidth",s.minWidth);Limit("maxWidth",s.maxWidth);
                    Limit("minHeight",s.minHeight);Limit("maxHeight",s.maxHeight);
#if UNITY_6000_7_OR_NEWER
                    if(s.overflow!=UIE.Overflow.Visible)node["overflow"]=(int)s.overflow;
#else
                    if(element.style.overflow.value==UIE.Overflow.Hidden)node["overflow"]=1;
#endif
                    if(s.textOverflow==UIE.TextOverflow.Ellipsis)node["textOverflow"]=1;
                    if(s.unityTextOverflowPosition!=UIE.TextOverflowPosition.End)node["unityTextOverflowPosition"]=(int)s.unityTextOverflowPosition;
                    if(s.unityEditorTextRenderingMode!=UIE.EditorTextRenderingMode.SDF)
                        node["unityEditorTextRenderingMode"]=(int)s.unityEditorTextRenderingMode;
                    if(s.unityTextGenerator!=UnityEngine.TextGeneratorType.Standard)node["unityTextGenerator"]=(int)s.unityTextGenerator;
                    if(s.unitySliceLeft!=0)node["unitySliceLeft"]=s.unitySliceLeft;
                    if(s.unitySliceRight!=0)node["unitySliceRight"]=s.unitySliceRight;
                    if(s.unitySliceBottom!=0)node["unitySliceBottom"]=s.unitySliceBottom;
                    if(s.unitySliceTop!=0)node["unitySliceTop"]=s.unitySliceTop;
                    if(s.unitySliceScale!=1)node["unitySliceScale"]=Finite(s.unitySliceScale);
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
                    var pivot=s.transformOrigin;
                    if(pivot!=new Vector3(element.layout.width*.5f,element.layout.height*.5f,0)&&
                        !float.IsNaN(pivot.x)&&!float.IsNaN(pivot.y)&&!float.IsNaN(pivot.z))node["origin"]=V(pivot);
                    if(s.rotate.angle.value!=0)node["rotation"]=s.rotate.angle.ToDegrees();
                    CaptureSurface(element,node);
                    if(node["textShadow"]?["blurRadius"]?.Value<float>()>0&&node["panelFont"]==null)
                        warnings.Add("text shadow blur on a fallback typeface");
                    CaptureElementMaterial(element,node,path);
                    var image=s.backgroundImage;
                    var vector=image.vectorImage;
                    Sprite sprite=image.sprite;
                    Texture texture=image.texture;
                    if(element is UIE.Image picture){
                        if(picture.vectorImage)vector=picture.vectorImage;
                        if(picture.sprite)sprite=picture.sprite;
                        if(picture.image)texture=picture.image;
                        node["tint"]=V(picture.tintColor);
                        node["scaleMode"]=(int)picture.scaleMode;
                        if(picture.sprite)node["sourceImage"]=Reference(picture.sprite,path);
                        else if(picture.image)node["sourceImage"]=Reference(picture.image,path);
                        var region=picture.uv;
                        if(region!=new Rect(0,0,1,1))node["uv"]=new JArray(region.x,region.y,region.width,region.height);
                        if(sprite)node["imageSize"]=V(sprite.rect.size);
                        else if(texture)node["imageSize"]=new JArray(texture.width,texture.height);
                    }else if(sprite||texture||vector){
                        node["tint"]=V(s.unityBackgroundImageTintColor);
                        if(sprite)node["imageSize"]=new JArray(sprite.rect.width,sprite.rect.height);
                        else if(texture)node["imageSize"]=new JArray(texture.width,texture.height);
#pragma warning disable CS0618
                        node["unityBackgroundScaleMode"]=(int)s.unityBackgroundScaleMode.value;
#pragma warning restore CS0618
                    }
                    if(vector)node["vector"]=ScriptableReference(vector,path);
                    if(sprite)node["graphic"]=new JObject{{"mesh",assets.PanelMesh(sprite)},{"texture",assets.TextureId(sprite.texture)}};
                    else if(texture is Texture2D tex){
                        var part=assets.Quad(UnitGraphic,Color.white)[0];
                        part["texture"]=assets.TextureId(tex);node["graphic"]=part;
                    }
                    if(image.renderTexture||texture&&!(texture is Texture2D))warnings.Add("render textures");
                    if(element is UIE.TextElement text){
                        node["text"]=text.text;node["fontSize"]=Finite(s.fontSize,14);node["color"]=V(s.color);
                        if(text is UIE.Button button&&button.ClassListContains("unity-button--with-icon")){
                            data["panelIcons"]=true;
                            var icon=button.iconImage;
                            if(icon.vectorImage)node["buttonIcon"]=ScriptableReference(icon.vectorImage,path+"/iconImage");
                            else if(icon.GetSelectedImage() is Object asset)node["buttonIcon"]=Reference(asset,path+"/iconImage");
#if UNITY_6000_7_OR_NEWER
                            else if(!icon.gradient.IsEmpty()){
                                node["buttonGradient"]=SavedGradient(icon.gradient);
                                data["panelSurfaces"]=true;
                            }
#endif
                            var baseCaption=((UIE.INotifyValueChanged<string>)text).value;
                            if(!string.IsNullOrEmpty(baseCaption))node["displayText"]=baseCaption;
                        }
                        node["align"]=(int)s.unityTextAlign;
                        if(s.unityFontStyleAndWeight!=FontStyle.Normal)node["fontStyle"]=(int)s.unityFontStyleAndWeight;
                        if(!text.enableRichText)node["plain"]=true;
                        var mark=text.selection;
                        if(mark.isSelectable||mark.selectAllOnFocus||mark.selectAllOnMouseUp||!mark.doubleClickSelectsWord||
                           !mark.tripleClickSelectsLine||text.parseEscapeSequences||!text.emojiFallbackSupport||!text.displayTooltipWhenElided){
                            node["textOptions"]=new JObject{
                                {"isSelectable",mark.isSelectable},{"selectAllOnFocus",mark.selectAllOnFocus},
                                {"selectAllOnMouseUp",mark.selectAllOnMouseUp},{"doubleClickSelectsWord",mark.doubleClickSelectsWord},
                                {"tripleClickSelectsLine",mark.tripleClickSelectsLine},{"parseEscapeSequences",text.parseEscapeSequences},
                                {"emojiFallbackSupport",text.emojiFallbackSupport},{"displayTooltipWhenElided",text.displayTooltipWhenElided}
                            };
                            data["panelSelection"]=true;
                        }
                    }
                    if(element is UIE.MinMaxSlider range){
                        data["panelRanges"]=true;
                        node["value"]=new JArray(range.minValue,range.maxValue);
                        node["low"]=range.lowLimit;node["high"]=range.highLimit;
                    }else if(element is UIE.BaseSlider<float> slider){
                        data["panelRanges"]=true;
                        node["fill"]=slider.fill;node["inverted"]=slider.inverted;
                        if(slider.showInputField){EnablePanelFields();node["showInputField"]=true;}
                        node["value"]=slider.value;node["low"]=slider.lowValue;node["high"]=slider.highValue;
                        node["pageSize"]=slider.pageSize;node["vertical"]=slider.direction==UIE.SliderDirection.Vertical;
                    }else if(element is UIE.SliderInt sliderInt){
                        data["panelRanges"]=true;
                        node["fill"]=sliderInt.fill;node["inverted"]=sliderInt.inverted;
                        if(sliderInt.showInputField){EnablePanelFields();node["showInputField"]=true;}
                        node["value"]=sliderInt.value;node["low"]=sliderInt.lowValue;node["high"]=sliderInt.highValue;
                        node["pageSize"]=sliderInt.pageSize;node["vertical"]=sliderInt.direction==UIE.SliderDirection.Vertical;
                    }else if(element is UIE.Toggle toggle){node["value"]=toggle.value?1:0;node["text"]=toggle.text;}
                    else if(element is UIE.EnumField popup){
                        data["valueContracts"]=true;
                        scripts.CaptureEnumField(popup,node);
                    }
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
                    if(element is UIE.RadioButton or UIE.RadioButtonGroup or UIE.GroupBox or UIE.Foldout){
                        data["panelGroups"]=true;
                        data["panelNavigation"]=true;
                        node["focusable"]=element.focusable;
                        if(element is UIE.Foldout foldout){
                            node["value"]=foldout.value?1:0;
                            node["text"]=foldout.text;
                            node["toggleOnLabelClick"]=foldout.toggleOnLabelClick;
                        }else if(element is UIE.GroupBox box){
                            node["text"]=box.text;
                        }else if(element is UIE.RadioButtonGroup buttons){
                            node["value"]=buttons.value;
                            // The public choices iterator includes radio buttons
                            // authored as children. Those are serialized separately.
                            var radioLabels=UIE.UQueryExtensions.Q<UIE.VisualElement>(buttons,"choicesContentContainer");
                            if(radioLabels==null)report.Error("PS460",path,"Missing generated radio button container.");
                            else node["choices"]=new JArray(radioLabels.Children().OfType<UIE.RadioButton>().Select(b=>b.text));
                        }else if(element is UIE.RadioButton radio){
                            node["value"]=radio.value?1:0;
                            node["text"]=radio.text;
                        }
                    }
                    if(element is UIE.BaseBoolField flag&&!flag.toggleOnLabelClick){
                        data["panelGroups"]=true;
                        node["toggleOnLabelClick"]=false;
                    }
                    if(element is UIE.TwoPaneSplitView split){
                        data["panelPanes"]=true;
                        node["fixedPaneIndex"]=split.fixedPaneIndex;
                        node["fixedPaneInitialDimension"]=split.fixedPaneInitialDimension;
                        node["orientation"]=(int)split.orientation;
                    }else if(element is UIE.HelpBox help){
                        data["panelPanes"]=true;
                        node["text"]=help.text;
                        node["messageType"]=(int)help.messageType;
#if UNITY_6000_7_OR_NEWER
                        node["buttonText"]=help.buttonText;
                        node["linkText"]=help.linkText;
                        node["linkHref"]=help.linkHref;
                        if(!string.IsNullOrEmpty(help.linkHref)){
                            data["deepLinks"]=true;
                            data["host"]??=new JObject();
                        }
#endif
                    }else if(element is UIE.TabView pages){
                        data["panelTabs"]=true;
                        node["selectedTabIndex"]=pages.selectedTabIndex;
                        node["reorderable"]=pages.reorderable;
                    }else if(element is UIE.Tab tab){
                        data["panelTabs"]=true;
                        node["label"]=tab.label;
                        node["closeable"]=tab.closeable;
                        var icon=tab.iconImage;
                        if(icon.vectorImage)node["tabIcon"]=ScriptableReference(icon.vectorImage,path+"/iconImage");
                        else if(icon.GetSelectedImage() is Object asset)node["tabIcon"]=Reference(asset,path+"/iconImage");
#if UNITY_6000_7_OR_NEWER
                        else if(!icon.gradient.IsEmpty()){
                            node["tabGradient"]=SavedGradient(icon.gradient);
                            data["panelSurfaces"]=true;
                        }
#endif
                    }else if(element is UIE.ToggleButtonGroup group){
                        data["panelTabs"]=data["i64"]=true;
                        node["label"]=group.label;
                        node["multiple"]=group.isMultipleSelection;
                        node["allowEmpty"]=group.allowEmptySelection;
                        var bits=group.value;
                        // JSON numbers cannot represent an arbitrary 64-bit bitset.
                        node["options"]=new JArray(Enumerable.Range(0,bits.length).Select(i=>bits[i]));
                    }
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
                        case UIE.BaseListView viewList:CaptureList(viewList,node,path,warnings);break;
                        case UIE.Scroller scroller:
                            data["scrollers"]=true;
                            node["low"]=scroller.lowValue;node["high"]=scroller.highValue;
                            node["value"]=scroller.value;node["directionAxis"]=(int)scroller.direction;
                            break;
                        case UIE.BaseTreeView tree:
                            data["trees"]=true;EnableLists();
                            CaptureScroll(UIE.UQueryExtensions.Q<UIE.ScrollView>(tree),node);
                            var treeOptions=new JObject{
                                {"fixedItemHeight",tree.fixedItemHeight},{"selectionType",(int)tree.selectionType},
                                {"showAlternatingRowBackgrounds",(int)tree.showAlternatingRowBackgrounds},
                                {"showBorder",tree.showBorder},{"virtualizationMethod",(int)tree.virtualizationMethod},
                                {"autoExpand",tree.autoExpand}
                            };
                            if(tree is UIE.TreeView simple&&simple.itemTemplate)treeOptions["template"]=Reference(simple.itemTemplate,path+"/itemTemplate");
                            if(tree is UIE.MultiColumnTreeView multi)
                                CaptureColumns(multi.columns,multi.sortColumnDescriptions,multi.sortingMode,node,path,warnings);
                            if(tree.reorderable)data["listDrag"]=true;
                            treeOptions["reorderable"]=tree.reorderable;
                            treeOptions["horizontalScrollingEnabled"]=tree.horizontalScrollingEnabled;
                            node["list"]=treeOptions;
                            break;
                    }
                    var hasParts=CapturePanelComponents(element,node,path);
                    bool isControl=element.GetType().Assembly!=typeof(UIE.VisualElement).Assembly;
                    bool generated=inheritedControl&&UxmlData(element)==null;
                    if(generated)node["generated"]=true;
                    else if(isControl)CaptureElementFactory(element,node,path);
                    var children=new JArray();
                    // Portable fields own the generated input surface. Keep
                    // UXML children added by the application. ProgressBar
                    // exposes the complete subtree, including its USS parts.
                    bool generatedSurface=node["entry"]!=null||node["list"]!=null||element is UIE.Scroller or UIE.BaseSlider<float> or
                        UIE.SliderInt or UIE.MinMaxSlider or UIE.Toggle or UIE.EnumField or UIE.DropdownField or UIE.HelpBox or UIE.RadioButton;
                    var groupHeading=element is UIE.GroupBox?element.Children().FirstOrDefault(c=>c is UIE.Label&&c.ClassListContains(UIE.GroupBox.labelUssClassName)):null;
                    foreach(var child in element.Children().ToArray()){
                        if((generatedSurface||child==groupHeading)&&UxmlData(child)==null)continue;
                        children.Add(Element(child,depth+1,inheritedControl||isControl||hasParts));
                    }
                    if(children.Count>0)node["children"]=children;
                    if(display==UIE.DisplayStyle.None){element.style.display=saved;Measure();}
                    return node;
                }
                int sheetStart=sheetNodes.Count;
                var result=Element(root,0);
                // Visibility is inherited. Baking the resolved hidden value on
                // every child makes the children stay hidden after a menu opens.
                // Probe the detached measurement tree one depth parity at a time.
                // This also distinguishes an explicit visible child of a visible
                // parent, without relying on private USS selector information.
                for(int parity=0;parity<2;parity++){
                    var parents=visibility.Where(x=>(x.depth&1)==parity && x.node["children"]!=null).ToArray();
                    if(parents.Length==0)continue;
                    try{
                        foreach(var item in parents)
                            item.element.style.visibility=item.value==UIE.Visibility.Hidden?UIE.Visibility.Visible:UIE.Visibility.Hidden;
                        Measure();
                        foreach(var child in visibility){
                            if(child.depth==0||(child.depth&1)==parity)continue;
                            if(child.element.resolvedStyle.visibility!=child.value)child.node.Remove("visibility");
                            else child.node["visibility"]=(int)child.value;
                        }
                    }
                    finally{
                        foreach(var item in parents)item.element.style.visibility=item.original;
                        Measure();
                    }
                }
                PanelDefaults(visibility.Select(item=>(item.element,item.node)),sheetStart,Measure);
                if(warnings.Count>0)report.Warn("PS147",path,(source?source.name:"Runtime panel")+" requires visual review for "+string.Join(", ",warnings.OrderBy(v=>v))+".");
                var output=new JObject{{"width",Finite(root.layout.width,size.x)},{"height",Finite(root.layout.height,size.y)},{"root",result}};
                if(Standalone&&inherited==null){
                    output["defaults"]=ControlDefaults(panel,Measure);
                    data["styleSheets"]=true;
                }
                return output;
            }finally{
                Object.DestroyImmediate(go);
                Object.DestroyImmediate(settings);
                Object.DestroyImmediate(target);
            }
        }
    }
}
