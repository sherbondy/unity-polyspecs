using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Retain the layout produced by Unity. Interactive value changes and
    // anchored positions are evaluated in this coordinate system on SPECS.
    internal sealed partial class SceneCompiler
    {
        bool needsDefaultUIActions;
        void CaptureInputModule(UnityEngine.InputSystem.UI.InputSystemUIInputModule source,JObject node,string path)
        {
            var references=new JObject();
            void Bind(string key,UnityEngine.InputSystem.InputActionReference value){
                if(!value||value.action==null)return;
                references[key]=inputs.Reference(value,path+"/"+key)["$action"];
            }
            Bind("point",source.point);
            Bind("leftClick",source.leftClick);
            Bind("rightClick",source.rightClick);
            Bind("middleClick",source.middleClick);
            Bind("move",source.move);
            Bind("submit",source.submit);
            Bind("cancel",source.cancel);
            Bind("scrollWheel",source.scrollWheel);
            Bind("trackedDevicePosition",source.trackedDevicePosition);
            Bind("trackedDeviceOrientation",source.trackedDeviceOrientation);
            var config=new JObject{
                {"enabled",source.enabled},{"bindings",references},
                {"moveRepeatDelay",source.moveRepeatDelay},{"moveRepeatRate",source.moveRepeatRate},
                {"deselectOnBackgroundClick",source.deselectOnBackgroundClick},
                {"pointerBehavior",(int)source.pointerBehavior},{"cursorLockBehavior",(int)source.cursorLockBehavior},
                {"scrollDeltaPerTick",source.scrollDeltaPerTick},
                {"trackedDeviceDragThresholdMultiplier",source.trackedDeviceDragThresholdMultiplier}
            };
            if(source.xrTrackingOrigin)config["origin"]=Id(source.xrTrackingOrigin);
            if(source.actionsAsset)config["asset"]=inputs.Asset(source.actionsAsset);
            else if(!references.Properties().Any(p=>p.Name!="move"))needsDefaultUIActions=true;
            config["order"]=ScriptOrder(source);
            if(Standalone&&HasSceneId(source)&&!string.IsNullOrEmpty(source.gameObject.scene.path))
                sceneScripts.Add((source,source.gameObject.scene,config));
            node["moduleInput"]=config;
            data["moduleInput"]=data["ui"]=true;
        }

        // Resolve defaults from the project's installed Input System package.
        // Never modify the live EventSystem or Unity's shared default actions.
        void CompileUIActions()
        {
            if(scripts.Creates("InputSystem.UI.InputSystemUIInputModule")||scripts.UsesDefaultUIActions)
                needsDefaultUIActions=true;
            if(needsDefaultUIActions){
                var folder=UnityEditor.PackageManager.PackageInfo.FindForAssembly(
                    typeof(UnityEngine.InputSystem.InputSystem).Assembly).assetPath;
                var asset=AssetDatabase.LoadAssetAtPath<UnityEngine.InputSystem.InputActionAsset>(
                    folder+"/InputSystem/Runtime/Plugins/PlayerInput/DefaultInputActions.inputactions");
                if(!asset)asset=AssetDatabase.LoadAssetAtPath<UnityEngine.InputSystem.InputActionAsset>(
                    folder+"/InputSystem/Plugins/PlayerInput/DefaultInputActions.inputactions");
                if(!asset)throw new NotSupportedException("Cannot load DefaultInputActions from the installed Input System package.");
                data["defaultUIAsset"]=inputs.Asset(asset);
            }
            if(needsDefaultUIActions||scripts.UsesUIInputModule)data["moduleInput"]=data["ui"]=true;
        }

        internal JArray Callbacks(string path,UnityEventBase signal,UnityEngine.Object owner=null,string field=null,string eventCode="PS219")
        {
            var output=new JArray();
            if(!Standalone||signal==null||signal.GetPersistentEventCount()==0)return output;
            using var serialized=owner&&field!=null?new SerializedObject(owner):null;
            var calls=serialized?.FindProperty(field)?.FindPropertyRelative("m_PersistentCalls.m_Calls");
            var eventType=signal.GetType();
            while(eventType!=null){
                if(eventType.IsGenericType){
                    var definition=eventType.GetGenericTypeDefinition();
                    if(definition==typeof(UnityEvent<>)||definition==typeof(UnityEvent<,>)||
                       definition==typeof(UnityEvent<,,>)||definition==typeof(UnityEvent<,,,>))break;
                }
                eventType=eventType.BaseType;
            }
            var dynamicTypes=eventType?.GetGenericArguments()??Type.EmptyTypes;
            for(int i=0;i<signal.GetPersistentEventCount();i++)
            {
                var state=signal.GetPersistentListenerState(i);
                var name=signal.GetPersistentMethodName(i);
                var target=signal.GetPersistentTarget(i);
                var call=calls!=null&&i<calls.arraySize?calls.GetArrayElementAtIndex(i):null;
                // Unity's + button inserts a blank persistent slot. Preserve
                // diagnostics for dangling object IDs, types or method names.
                if(!target&&string.IsNullOrEmpty(name)&&
#if UNITY_6000_4_OR_NEWER
                    call?.FindPropertyRelative("m_Target")?.objectReferenceEntityIdValue==EntityId.None&&
#else
                    call?.FindPropertyRelative("m_Target")?.objectReferenceInstanceIDValue==0&&
#endif
                    string.IsNullOrEmpty(call.FindPropertyRelative("m_TargetAssemblyTypeName")?.stringValue)){
                    output.Add(new JObject{{"missing",true},{"name",name??""},{"state",(int)state}});
                    continue;
                }
                var receiverName=call?.FindPropertyRelative("m_TargetAssemblyTypeName")?.stringValue;
                void Missing()
                {
                    output.Add(new JObject{{"missing",true},{"name",name??""},{"state",(int)state}});
                    var label=string.IsNullOrEmpty(receiverName)?"unknown":receiverName.Split(',')[0];
                    report.Warn("PS218",path,$"Missing UnityEvent receiver at listener {i+1} ({label}.{name}).");
                }
                Type type=target?target.GetType():null;
                if(!target&&!string.IsNullOrEmpty(receiverName))
                {
                    try{type=Type.GetType(receiverName,false);}catch(ArgumentException){/* stale serialized type */}
                }
                if(type==null||string.IsNullOrEmpty(name)){Missing();continue;}
                var mode=call?.FindPropertyRelative("m_Mode")?.intValue??-1;
                var args=call?.FindPropertyRelative("m_Arguments");
                Type argument=null;
                JToken constant=null;
                if(mode==2){
                    var obj=args.FindPropertyRelative("m_ObjectArgument").objectReferenceValue;
                    argument=Type.GetType(args.FindPropertyRelative("m_ObjectArgumentAssemblyTypeName").stringValue,false)??typeof(UnityEngine.Object);
                    constant=Reference(obj,path);
                }
                if(mode==3){argument=typeof(int);constant=args.FindPropertyRelative("m_IntArgument").intValue;}
                if(mode==4){argument=typeof(float);constant=args.FindPropertyRelative("m_FloatArgument").floatValue;}
                if(mode==5){argument=typeof(string);constant=args.FindPropertyRelative("m_StringArgument").stringValue;}
                if(mode==6){argument=typeof(bool);constant=args.FindPropertyRelative("m_BoolArgument").boolValue?1:0;}
                var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Static|
                    (target?BindingFlags.Instance:BindingFlags.Default);
                var signature=mode<=0?dynamicTypes:argument==null?Type.EmptyTypes:new[]{argument};
                var action=type.GetMethod(name,flags,null,signature,null);
                if(action==null&&mode<0)action=type.GetMethod(name,flags,null,Type.EmptyTypes,null);
                // Unity skips serialized listeners whose method has since
                // been removed. Keep signature mismatches as export errors.
                if(action==null&&(!target||!type.GetMethods(flags).Any(method=>method.Name==name))){Missing();continue;}
                if(action==null||action.ReturnType!=typeof(void))
                {report.Error(eventCode,path,"Use a parameterless game method or a matching event argument for "+name+".");continue;}
                var record=new JObject{{"target",action.IsStatic?null:Reference(target,path)},{"args",action.GetParameters().Length},
                    {"name",name},{"state",(int)state}};
                if(constant!=null)record["constant"]=constant;
                if(scripts.IsGameMethod(action))
                    record["method"]=scripts.RegisterCallback(action);
                else if(scripts.TryRegisterListener(action,out int listener))
                    record["method"]=listener;
                else if(target is MonoBehaviour receiver&&((type.Namespace?.StartsWith("UnityEngine.",StringComparison.Ordinal)!=true&&type.Namespace!="UnityEngine")||
                    AssetDatabase.GetAssetPath(MonoScript.FromMonoBehaviour(receiver)).StartsWith("Assets/",StringComparison.Ordinal)))
                    record["method"]=scripts.RegisterCallback(action);
                else if(target is ScriptableObject data&&AssetDatabase.GetAssetPath(MonoScript.FromScriptableObject(data)).StartsWith("Assets/",StringComparison.Ordinal))
                    record["method"]=scripts.RegisterCallback(action);
                else {report.Error(eventCode,path,"Unsupported event target "+type.Name+"."+name);continue;}
                output.Add(record);
            }
            return output;
        }
        internal static string KeyboardLayout(bool secret,string validation,TouchScreenKeyboardType keyboard)
        {
            if(secret)return validation=="Digit"||validation=="Integer"?"Pin":"Password";
            if(validation=="EmailAddress"||keyboard==TouchScreenKeyboardType.EmailAddress)return "Email";
            if(keyboard==TouchScreenKeyboardType.URL)return "Url";
            if(keyboard==TouchScreenKeyboardType.PhonePad)return "Phone";
            if(validation=="Digit"||validation=="Integer"||validation=="Decimal"||
                keyboard==TouchScreenKeyboardType.NumberPad||keyboard==TouchScreenKeyboardType.NumbersAndPunctuation||
                keyboard==TouchScreenKeyboardType.DecimalPad)return "Num";
            return "Text";
        }

        // An editable field needs the Text Input permission only for a standalone
        // Lens. Keep the keyboard module out of projects with no text entry.
        void TextField(string path,JObject control,JObject events,Selectable field,Graphic label,Graphic placeholder,
            string value,int limit,bool readOnly,string validation,string line,TouchScreenKeyboardType keyboard,
            bool secret,char mask,bool selectAll,UnityEventBase changed,UnityEventBase submitted,UnityEventBase ended)
        {
            if(!label)report.Error("PS223",path,"Assign a Text Component before exporting an editable field.");
            if(secret&&!string.IsNullOrEmpty(value))
                report.Error("PS223",path,"Clear the starting value on a masked input field before export.");
            string layout=KeyboardLayout(secret,validation,keyboard);
            data["keyboard"]=true;
            control["edit"]=new JObject{
                {"label",label?Id(label.transform):0},{"placeholder",placeholder?Id(placeholder.transform):0},
                {"text",secret?"":value??""},{"limit",limit},{"readOnly",readOnly},{"validation",validation},{"line",line},
                {"layout",layout},{"mask",secret?mask.ToString():""},{"selectAll",selectAll}};
            if(field is InputField input){
                if(Standalone)scripts.LinkFieldValidation();
                var edit=(JObject)control["edit"];
                edit["contentType"]=(int)input.contentType;
                edit["inputType"]=(int)input.inputType;
                edit["keyboardType"]=(int)input.keyboardType;
                edit["asteriskChar"]=(int)input.asteriskChar;
                edit["caretWidth"]=input.caretWidth;
                edit["caretBlinkRate"]=input.caretBlinkRate;
                edit["customCaretColor"]=input.customCaretColor;
                var caret=new SerializedObject(input).FindProperty("m_CaretColor");
                if(caret!=null)edit["caretColor"]=V(caret.colorValue);
                edit["selectionColor"]=V(input.selectionColor);
                edit["shouldActivateOnSelect"]=input.shouldActivateOnSelect;
                edit["shouldHideMobileInput"]=input.shouldHideMobileInput;
            }
            events["onValueChanged"]=Callbacks(path,changed,field,"m_OnValueChanged");
            events["onSubmit"]=Callbacks(path,submitted,field,"m_OnSubmit");
            events["onEndEdit"]=Callbacks(path,ended,field,field is InputField?"m_OnDidEndEdit":"m_OnEndEdit");
        }
        static readonly MethodInfo PopulateImage=typeof(Image).GetMethod("OnPopulateMesh",
            BindingFlags.NonPublic|BindingFlags.Instance,null,new[]{typeof(VertexHelper)},null);

        JArray ImageMesh(Image image)
        {
            var current=image.canvasRenderer.GetMesh();
            if(current&&current.vertexCount>=3)
                return assets.Graphic(current,image.color,image.mainTexture as Texture2D);
            // Rows outside a viewport can be culled before uGUI generates a
            // mesh. Ask the Image to populate an isolated buffer without
            // changing the scene, toggling masks or scrolling the viewport.
            if(PopulateImage==null||image.GetType()!=typeof(Image))return null;
            using var buffer=new VertexHelper();
            PopulateImage.Invoke(image,new object[]{buffer});
            if(buffer.currentVertCount<3)return null;
            var generated=new Mesh{name="UI "+image.name};
            try{
                buffer.FillMesh(generated);
                return assets.Graphic(generated,image.color,image.mainTexture as Texture2D);
            }finally{UnityEngine.Object.DestroyImmediate(generated);}
        }
        // Querying an EventSystem can reach raycasters outside the UI tree.
        // Only collect these camera and sorting settings when scripts need them.
        void CaptureRaycasters(JArray nodes)
        {
            data["uiRays"]=true;data["canvasApi"]=true;data["ui"]=true;
            for(int i=0;i<nodes.Count;i++){
                var tr=objects[i];
                if(!tr)continue;
                var node=(JObject)nodes[i];
                if(node["projection"] is JObject view&&tr.TryGetComponent<Camera>(out var cam)){
                    view["depth"]=cam.depth;
                    if(cam.targetDisplay!=0)view["targetDisplay"]=cam.targetDisplay;
                }
                foreach(var caster in tr.GetComponents<BaseRaycaster>()){
                    JObject config;
                    if(caster is GraphicRaycaster graphic){
                        var canvas=tr.GetComponent<Canvas>();
                        if(!canvas)continue;
                        config=new JObject{{"type","UI.GraphicRaycaster"},{"ignoreReversedGraphics",graphic.ignoreReversedGraphics},
                            {"blockingObjects",(int)graphic.blockingObjects},{"blockingMask",graphic.blockingMask.value},
                            {"layer",canvas.sortingLayerID},{"priority",SortingLayer.GetLayerValueFromID(canvas.sortingLayerID)}};
                        if((graphic.blockingObjects&GraphicRaycaster.BlockingObjects.TwoD)!=0||
                            scripts.RaycasterEditsBlocking)data["queries2D"]=true;
                    }else if(caster is PhysicsRaycaster physics){
                        var planar=physics is Physics2DRaycaster;
                        if(planar)data["queries2D"]=true;
                        config=new JObject{{"type",planar?"EventSystems.Physics2DRaycaster":"EventSystems.PhysicsRaycaster"},
                            {"eventMask",physics.eventMask.value},{"maxRayIntersections",physics.maxRayIntersections}};
                    }else continue;
                    if(Standalone&&scripts.Compiles(caster.GetType()))config["derived"]=TypeKey(caster.GetType());
                    if(!caster.enabled)config["enabled"]=false;
                    if(node["casters"]==null)node["casters"]=new JArray();
                    ((JArray)node["casters"]).Add(config);
                }
            }
        }

        // A package can implement a complete control directly above
        // Selectable. Keep its C# implementation, registered events and
        // serialized fields, just as for a custom Graphic.
        bool ManagedSelectable(Selectable value)
        {
            if(!Standalone||!value||!scripts.Compiles(value.GetType()))return false;
            var parent=value.GetType();
            while(parent!=null&&scripts.Compiles(parent))parent=parent.BaseType;
            return parent==typeof(Selectable);
        }

        bool CustomGeometry(Graphic graphic)
        {
            if(Standalone){
                if(scripts.Compiles(graphic.GetType()))return true;
                if(graphic.GetType().Assembly!=typeof(Graphic).Assembly)
                    throw new NotSupportedException("Include the managed player assembly for "+graphic.GetType().FullName+" to export its geometry and behaviour.");
            }
            if(graphic is Image or RawImage or Text or TMP_Text)return false;
            var assembly=graphic.GetType().Assembly;
            return assembly!=typeof(Graphic).Assembly&&assembly!=typeof(TMP_Text).Assembly;
        }

        void CaptureUI(JObject node,GameObject go,string path)
        {
            if(Standalone&&go.TryGetComponent<EventTrigger>(out _))
            {
                var entries=new JArray();
                foreach(var trigger in go.GetComponents<EventTrigger>())
                {
                    if(trigger.GetType()!=typeof(EventTrigger))continue;
                    var events=new JObject();
                    for(int i=0;i<trigger.triggers.Count;i++)
                    {
                        var entry=trigger.triggers[i];
                        if(entry==null)continue;
                        string key="On"+entry.eventID;
                        var listeners=Callbacks(path+"."+key,entry.callback,trigger,"m_Delegates.Array.data["+i+"].callback");
                        if(events[key]==null)events[key]=new JArray();
                        foreach(var listener in listeners)((JArray)events[key]).Add(listener);
                    }
                    entries.Add(new JObject{{"enabled",trigger.enabled},{"events",events}});
                }
                if(entries.Count!=0){data["ui"]=true;node["triggers"]=entries;}
            }
            if(Standalone&&go.TryGetComponent<UnityEngine.EventSystems.EventSystem>(out var system))
            {
                data["ui"]=true;
                var modules=system.GetComponents<BaseInputModule>();
                var activeModule=modules.FirstOrDefault(m=>m&&m.enabled)??
                    modules.OfType<UnityEngine.InputSystem.UI.InputSystemUIInputModule>().FirstOrDefault();
                if(activeModule is UnityEngine.InputSystem.UI.InputSystemUIInputModule uiInput)
                    CaptureInputModule(uiInput,node,path);
                node["events"]=new JObject{{"enabled",system.enabled},{"order",ScriptOrder(system)},{"module",activeModule?TypeKey(activeModule.GetType()):null},
                    {"first",system.firstSelectedGameObject?Id(system.firstSelectedGameObject.transform):0},
                    {"threshold",system.pixelDragThreshold},{"navigate",system.sendNavigationEvents}};
            }
            if(!(go.transform is RectTransform originalRect))return;
            var rect=Measured(originalRect);
            var ui=new JObject();
            int Key(Component c)=>c?Id(c.transform):0;
            if(go.TryGetComponent<Canvas>(out var canvas))
            {
                ui["canvas"]=true;ui["enabled"]=canvas.enabled;ui["screen"]=canvas.renderMode!=RenderMode.WorldSpace;
                ui["sorting"]=canvas.sortingOrder;
                if(canvas.sortingLayerID!=0){
                    ui["layerID"]=canvas.sortingLayerID;
                    ui["layerValue"]=SortingLayer.GetLayerValueFromID(canvas.sortingLayerID);
                }
                if(canvas.renderMode==RenderMode.ScreenSpaceCamera)ui["screenCamera"]=true;
                if(canvas.worldCamera)ui["eventCamera"]=Key(canvas.worldCamera);
                if(Standalone&&go.TryGetComponent<CanvasScaler>(out var scaler)){
                    data["canvasApi"]=data["layout"]=true;
                    ui["scaler"]=new JObject{{"enabled",scaler.enabled},{"uiScaleMode",(int)scaler.uiScaleMode},
                        {"scaleFactor",scaler.scaleFactor},{"referencePixelsPerUnit",scaler.referencePixelsPerUnit},
                        {"referenceResolution",V(scaler.referenceResolution)},{"screenMatchMode",(int)scaler.screenMatchMode},
                        {"matchWidthOrHeight",scaler.matchWidthOrHeight},{"physicalUnit",(int)scaler.physicalUnit},
                        {"fallbackScreenDPI",scaler.fallbackScreenDPI},{"defaultSpriteDPI",scaler.defaultSpriteDPI},
                        {"dynamicPixelsPerUnit",scaler.dynamicPixelsPerUnit}};
                }
                if(canvas.scaleFactor!=1)ui["scaleFactor"]=canvas.scaleFactor;
                if(canvas.referencePixelsPerUnit!=100)ui["referencePixels"]=canvas.referencePixelsPerUnit;
                if(canvas.pixelPerfect)ui["pixelPerfect"]=true;
                if(canvas.overridePixelPerfect)ui["pixelOverride"]=true;
                if(canvas.planeDistance!=100)ui["distance"]=canvas.planeDistance;
                if(canvas.overrideSorting)ui["overrideSorting"]=true;
                if(canvas.targetDisplay!=0)ui["targetDisplay"]=canvas.targetDisplay;
                if(canvas.vertexColorAlwaysGammaSpace)ui["vertexGamma"]=true;
                if(canvas.normalizedSortingGridSize!=.1f)ui["sortingGrid"]=canvas.normalizedSortingGridSize;
                if((int)canvas.updateRectTransformForStandalone!=0)ui["resizeMode"]=(int)canvas.updateRectTransformForStandalone;
            }
            if(go.TryGetComponent<CanvasGroup>(out var group))
            {
                ui["group"]=new JObject{{"enabled",group.enabled},{"alpha",group.alpha},{"blocks",group.blocksRaycasts},
                    {"interact",group.interactable},{"ignore",group.ignoreParentGroups}};
            }
            if(go.TryGetComponent<Graphic>(out var graphic)&&Standalone&&CustomGeometry(graphic)&&
                go.TryGetComponent<Renderer>(out _)&&!go.TryGetComponent<CanvasRenderer>(out _)){
                ui["meshGraphic"]=true;
                ui["ink"]=V(graphic.color);
                data["graphicMeshes"]=data["layout"]=data["canvasApi"]=true;
            }
            else if(graphic&&(!(graphic is TextMeshPro)||CustomGeometry(graphic)))
            {
                if(Standalone&&graphic is Image or RawImage)CaptureGraphicShader(graphic,node,path);
                ui["ray"]=graphic.raycastTarget;
                var hitPadding=graphic.raycastPadding;
                if(hitPadding!=Vector4.zero)ui["hitPadding"]=new JArray(hitPadding.x,hitPadding.y,hitPadding.z,hitPadding.w);
                if(live){
                    ui["tint"]=V(graphic.canvasRenderer.GetColor());
                    if(graphic.canvasRenderer.cull)ui["cull"]=true;
                }
                if(graphic is MaskableGraphic masked&&!masked.maskable)ui["maskable"]=false;
                node["visible"]=graphic.enabled;
                // Unity's generated graphic mesh preserves slices, borders and packed sprite UVs.
                if(graphic is Image image)
                {
                    ui["fill"]=image.fillAmount;
                    if(image.type==Image.Type.Filled)
                    {
                        ui["fillMethod"]=(int)image.fillMethod;ui["fillOrigin"]=image.fillOrigin;
                        if(!Standalone&&!live&&(int)image.fillMethod>1)report.Warn("PS111",path,"Radial image fill uses captured geometry in a preview.");
                    }
                    if(image.type==Image.Type.Sliced||image.type==Image.Type.Tiled||image.type==Image.Type.Filled&&(int)image.fillMethod>1||
                        image.type==Image.Type.Simple&&(image.preserveAspect||image.useSpriteMesh))
                    {
                        var mirror=rect==originalRect?image:rect.GetComponent<Image>();
                        var mesh=ImageMesh(mirror?mirror:image);
                        if(mesh!=null)node["parts"]=mesh;
                        else if(Standalone||live)ui["rebuild"]=true;
                        else report.Warn("PS111",path,"No UI mesh at capture. Exported a quad.");
                    }
                }
                if(graphic is RawImage raw)
                {
                    node["kind"]="UI.RawImage";
                    node["parts"]=assets.RawImage(raw,rect.rect);
                }
                if(CustomGeometry(graphic)){
                    var texture=graphic.mainTexture as Texture2D;
                    node["kind"]=TypeKey(graphic.GetType());
                    if(Standalone){
                        data["graphicMeshes"]=true;
                        data["layout"]=true;data["canvasApi"]=true;
                        ui["customGraphic"]=true;
                        ui["ink"]=V(graphic.color);
                        var slot=assets.Quad(new Rect(-.5f,-.5f,1,1),Color.white);
                        if(texture&&texture!=Texture2D.whiteTexture)slot[0]["texture"]=assets.TextureId(texture);
                        node["parts"]=slot;
                    }else{
                        var mesh=graphic.canvasRenderer.GetMesh();
                        if(mesh&&mesh.vertexCount>=3)node["parts"]=assets.Graphic(mesh,graphic.color,texture);
                        else report.Warn("PS111",path,"Custom uGUI mesh is not populated. Refresh the canvas before capturing the preview.");
                    }
                }
                if(node["parts"] is JArray parts)foreach(var part in parts)part["transparent"]=true;
                if(graphic is Text label){
                    ui["alignment"]=(int)label.alignment;
                    var owner=label.GetComponentInParent<InputField>(true);
                    if(!label.supportRichText||owner&&owner.textComponent==label)ui["plain"]=true;
                }
                if(!Standalone&&graphic is TextMeshProUGUI tmp){
                    var owner=tmp.GetComponentInParent<TMP_InputField>(true);
                    if(!tmp.richText||owner&&owner.textComponent==tmp)ui["plain"]=true;
                    string anchor=tmp.alignment.ToString();
                    int row=anchor.Contains("Top")?0:anchor.Contains("Bottom")?2:1;
                    ui["alignment"]=row*3+(anchor.Contains("Left")?0:anchor.Contains("Right")?2:1);
                }
            }
            if(!graphic&&go.GetComponent<CanvasRenderer>())ui["renderer"]=true;
            if(go.TryGetComponent<ToggleGroup>(out var groupToggle)){
                ui["allowOff"]=groupToggle.allowSwitchOff;
                if(!groupToggle.enabled)ui["groupEnabled"]=false;
                if(Standalone)data["choices"]=true;
            }
            if(Standalone&&go.TryGetComponent<Selectable>(out var selectable))
            {
                var control=new JObject{{"type",TypeKey(selectable is Button?typeof(Button):selectable.GetType())},{"enabled",selectable.enabled},
                    {"interactable",selectable.interactable},{"target",Key(selectable.targetGraphic)}};
                var nav=selectable.navigation;
                if(nav.mode!=Navigation.Mode.Automatic||nav.wrapAround)
                    control["nav"]=new JObject{{"mode",(int)nav.mode},{"wrap",nav.wrapAround},
                        {"links",new JArray(Key(nav.selectOnLeft),Key(nav.selectOnUp),Key(nav.selectOnRight),Key(nav.selectOnDown))}};
                CaptureTransition(control,selectable);
                var events=new JObject();
                if(ManagedSelectable(selectable)){
                    if(selectable is TMP_InputField secure&&secure.inputType==TMP_InputField.InputType.Password&&
                        !string.IsNullOrEmpty(secure.text))
                        report.Error("PS223",path,"Clear the starting value on a masked input field before export.");
                    control["type"]=TypeKey(typeof(Selectable));
                    control["derived"]=TypeKey(selectable.GetType());
                }
                else switch(selectable){
                    case Button button:
                        if(button.GetType()!=typeof(Button))control["derived"]=TypeKey(button.GetType());
                        events["onClick"]=Callbacks(path,button.onClick,button,"m_OnClick");
                        break;
                    case Toggle toggle:
                        data["choices"]=true;
                        control["toggleTransition"]=(int)toggle.toggleTransition;
                        control["value"]=toggle.isOn?1:0;control["graphic"]=Key(toggle.graphic);control["group"]=Key(toggle.group);
                        events["onValueChanged"]=Callbacks(path,toggle.onValueChanged,toggle,"onValueChanged");
                        break;
                    case Slider slider:
                        data["layout"]=true;control["drive"]=true;
                        control["value"]=slider.value;control["min"]=slider.minValue;control["max"]=slider.maxValue;
                        control["whole"]=slider.wholeNumbers;control["direction"]=(int)slider.direction;
                        control["handle"]=Key(slider.handleRect);control["fill"]=Key(slider.fillRect);
                        control["track"]=Key(slider.handleRect?slider.handleRect.parent:slider.fillRect?slider.fillRect.parent:rect);
                        events["onValueChanged"]=Callbacks(path,slider.onValueChanged,slider,"m_OnValueChanged");
                        break;
                    case Scrollbar scrollbar:
                        data["layout"]=true;control["drive"]=true;
                        control["value"]=scrollbar.value;control["size"]=scrollbar.size;control["steps"]=scrollbar.numberOfSteps;
                        control["min"]=0;control["max"]=1;control["direction"]=(int)scrollbar.direction;
                        control["handle"]=Key(scrollbar.handleRect);control["track"]=Key(scrollbar.handleRect?scrollbar.handleRect.parent:rect);
                        events["onValueChanged"]=Callbacks(path,scrollbar.onValueChanged,scrollbar,"m_OnValueChanged");
                        break;
                    case InputField input:
                        TextField(path,control,events,input,input.textComponent,input.placeholder,input.text,input.characterLimit,
                            input.readOnly,input.characterValidation.ToString(),input.lineType.ToString(),input.keyboardType,
                            input.inputType==InputField.InputType.Password,input.asteriskChar,true,
                            input.onValueChanged,input.onSubmit,input.onEndEdit);
                        break;
                    case Dropdown dropdown:
                        control["value"]=dropdown.value;control["caption"]=Key(dropdown.captionText);
                        Choices(control,dropdown.template,dropdown.captionImage,dropdown.itemText,dropdown.itemImage,
                            dropdown.alphaFadeSpeed,dropdown.options.Select(o=>Option(o.text,o.image,null)));
                        events["onValueChanged"]=Callbacks(path,dropdown.onValueChanged,dropdown,"m_OnValueChanged");
                        break;
                    default:
                        report.Warn("PS221",path,selectable.GetType().Name+" is static in standalone. Use Play to Lens for its events.");
                        control=null;break;
                }
                if(control!=null){
                    if(control["options"]!=null)control["panel"]=assets.Quad(rect.rect,Color.white)[0]["mesh"].DeepClone();
                    control["events"]=events;ui["control"]=control;
                }
            }
            if(go.TryGetComponent<RectMask2D>(out var clip))
            {
                var p=clip.padding;var softness=clip.softness;
                ui["mask"]=new JObject{{"enabled",clip.enabled},{"padding",new JArray(p.x,p.y,p.z,p.w)},
                    {"softness",new JArray(softness.x,softness.y)}};
                if(go.GetComponentInChildren<Text>(true)||go.GetComponentInChildren<TextMeshProUGUI>(true)){
                    ui["mask"]["stencil"]=true;data["canvasMasks"]=true;
                }
                if(softness!=Vector2Int.zero)report.Warn("PS222",path,"Soft masks use vertex alpha on UI meshes. Native Lens text uses the rectangular edge.");
                data["clip"]=true;
            }
            if(go.TryGetComponent<Mask>(out var mask))
            {
                ui["mask"]=new JObject{{"enabled",mask.enabled},{"rectOnly",true},{"show",mask.showMaskGraphic}};
                if(mask.graphic is Image||mask.graphic is RawImage){
                    ui["mask"]["stencil"]=true;data["canvasMasks"]=true;
                }else report.Warn("PS222",path,"A stencil writer needs an Image or RawImage. Using the rectangular bounds.");
                data["clip"]=true;
            }
            if(Standalone&&go.TryGetComponent<ScrollRect>(out var scroll))
            {
                if(!scroll.content||Key(scroll.content)==0)
                    report.Warn("PS225",path,"ScrollRect needs a content RectTransform in the exported hierarchy.");
                else{
                    var view=scroll.viewport?scroll.viewport:rect;
                    if(Key(view)==0||scroll.content.parent!=view||scroll.content.localRotation!=Quaternion.identity||
                        scroll.content.localScale!=Vector3.one)
                        report.Warn("PS225",path,"Use a direct child of the viewport with identity rotation and unit scale for scrolling.");
                    var h=scroll.horizontalScrollbar;var v=scroll.verticalScrollbar;
                    bool direct=view.parent==rect&&(!v||v.transform.parent==rect)&&(!h||h.transform.parent==rect);
                    if(!direct&&(v&&scroll.verticalScrollbarVisibility==ScrollRect.ScrollbarVisibility.AutoHideAndExpandViewport||
                        h&&scroll.horizontalScrollbarVisibility==ScrollRect.ScrollbarVisibility.AutoHideAndExpandViewport))
                        report.Warn("PS225",path,"Viewport expansion requires the viewport and both scrollbars to be direct children of the ScrollRect.");
                    data["layout"]=true;
                    ui["scroll"]=new JObject{
                        {"enabled",scroll.enabled},{"content",Key(scroll.content)},{"viewport",Key(scroll.viewport)},
                        {"horizontal",scroll.horizontal},{"vertical",scroll.vertical},{"bars",new JArray(Key(scroll.horizontalScrollbar),Key(scroll.verticalScrollbar))},
                        {"visibility",new JArray((int)scroll.horizontalScrollbarVisibility,(int)scroll.verticalScrollbarVisibility)},
                        {"spacing",new JArray(scroll.horizontalScrollbarSpacing,scroll.verticalScrollbarSpacing)},
                        {"movementType",(int)scroll.movementType},{"elasticity",scroll.elasticity},
                        {"inertia",scroll.inertia},{"decelerationRate",scroll.decelerationRate},{"scrollSensitivity",scroll.scrollSensitivity},
                        {"events",new JObject{{"onValueChanged",Callbacks(path,scroll.onValueChanged,scroll,"m_OnValueChanged")}}}};
                    data["scroll"]=true;
                }
            }
            if(Standalone)CaptureLayout(ui,rect,path);
            if(ui.HasValues||rect.GetComponentInParent<Canvas>(true))
            {
                ui["anchor"]=V(rect.anchoredPosition);ui["size"]=V(rect.sizeDelta);ui["pivot"]=V(rect.pivot);
                node["ui"]=ui;
                if(ui["meshGraphic"]==null&&!string.IsNullOrEmpty((string)node["kind"]))node["order"]=1000+((JArray)data["nodes"]).Count;
                if(Standalone||live)data["ui"]=true;
            }
        }
    }
}
