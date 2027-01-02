using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.U2D;
using UnityEngine.UI;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        int cameraViewportWidth;
        // Zero means no screen panel has requested a pixel grid. A negative
        // value records a conflict, independent of document traversal order.
        int panelViewportWidth;
        readonly List<(Component instance,Scene scene,JObject row)> scenePhysics=new List<(Component,Scene,JObject)>();
        readonly List<(Component instance,Scene scene,JObject row)> sceneScripts=new List<(Component,Scene,JObject)>();
        readonly SavedOrder savedOrder=new SavedOrder();
        readonly Dictionary<Type,int> execution=new Dictionary<Type,int>();
        readonly BuildOptions options;
        readonly BuildReport report;
        internal readonly ScriptCompiler scripts;
        internal NativePluginBuild plugin;
        readonly ISceneAdapter[] adapters;
        readonly IViewAdapter[] views;
        internal readonly LiveMeshFeed liveMeshes=new LiveMeshFeed();
        internal readonly HashSet<int> liveCarriers=new HashSet<int>();
        internal BuildReport Report=>report;
        internal bool Standalone=>options.mode==BuildMode.Standalone;
        internal bool Live=>live;
        internal readonly Dictionary<int,Func<JArray>> liveOptions=new Dictionary<int,Func<JArray>>();
        readonly Dictionary<Transform,int> ids=new Dictionary<Transform,int>();
        readonly List<Transform> objects=new List<Transform>();
        readonly HashSet<Transform> templates=new HashSet<Transform>();
        internal readonly AssetCompiler assets;
        internal readonly ActionCatalog inputs;
        internal readonly JObject data=new JObject();
        internal string program="[]";
        readonly PolyVolume volume;
        readonly Camera camera;
        readonly bool live;
        internal SceneCompiler(BuildOptions opts,BuildReport result)
        {
            options=opts;
            live=opts.mode==BuildMode.Live;
            report=result;
            if(Standalone&&opts.viewportWidth>0)data["viewportWidth"]=opts.viewportWidth;
            if(Standalone&&opts.viewportDpi>0)data["viewportDpi"]=opts.viewportDpi;
            if(opts.apiUsageFrame!=0&&opts.mode==BuildMode.Standalone){
                report.apiUsageSlots=new List<string>();
                report.apiUsageAssemblies=new SortedDictionary<string,List<int>>(StringComparer.Ordinal);
            }
            scripts=new ScriptCompiler(report,opts.mode==BuildMode.Standalone?opts.managedPackages:null){
                IncludeGizmos=opts.drawGizmos,
                DevelopmentPlayer=opts.profileFrames,
                IncludeSourceLocations=opts.includeSourceLocations,
                FixedPlatform=live?(int?)null:(int)(opts.playerProfile==PlayerProfile.Mobile?
                    RuntimePlatform.Android:RuntimePlatform.EmbeddedLinuxArm64)
            };
#if UNITY_6000_7_OR_NEWER
            if(Standalone){
                scripts.CaptureMetadata=TableMetadata;
                scripts.CaptureLocaleAsset=Reference;
            }
#endif
            if(!live)scripts.BundleManifestPath=opts.assetBundleManifestPath;
            inputs=new ActionCatalog(report);
            if(Standalone){
                inputs.RetainInteractions=scripts.RequireInteractionContext;
                inputs.RetainDevicePath=scripts.RetainDevicePath;
            }
            adapters=TypeCache.GetTypesDerivedFrom<ISceneAdapter>().Where(t=>!t.IsAbstract&&!t.IsInterface)
                .OrderBy(t=>t.FullName,StringComparer.Ordinal).Select(t=>(ISceneAdapter)Activator.CreateInstance(t)).ToArray();
            views=adapters.OfType<IViewAdapter>().ToArray();
            var active=SceneManager.GetActiveScene();
            bool Included(Component c)=>c.gameObject.scene==active||live&&c.gameObject.scene.isLoaded;
            var volumes=SceneObjects.Loaded<PolyVolume>()
                .Where(c=>c.enabled&&Included(c)).OrderByDescending(c=>c.gameObject.scene==active).ToArray();
            if(volumes.Length>1)report.Error("PS001","Scene","Only one active PolyVolume is allowed.");
            volume=volumes.FirstOrDefault();
            camera=SceneObjects.Loaded<Camera>()
                .Where(c=>c.enabled&&Included(c)).OrderByDescending(c=>c.gameObject.scene==active)
                .ThenBy(c=>IsOverlay(c)).ThenByDescending(c=>!c.targetTexture).ThenByDescending(c=>c.CompareTag("MainCamera")).ThenByDescending(c=>c.depth).FirstOrDefault();
            assets=new AssetCompiler(report,volume?Math.Min(volume.textureLimit,opts.textureLimit):opts.textureLimit,opts.includeAudio&&!live){prepared=opts.preparedAssets,encoding=opts.audioEncoding,canStream=opts.native,variants=opts.audioVariants};
            if(Standalone)assets.AssetType=scripts.AssetType;
            if(Standalone)assets.collectCustom=CollectTexture;
        }
        // XRI pools attach transforms while users select, release and switch
        // hands. Empty leaves have no render or input state in Play to Lens.
        internal static bool VisibleInTree(Transform t,bool isLive)
        {
            var go=t.gameObject;
            if(isLive&&t.childCount==0&&go.GetComponentCount()==1)return false;
            return !t.GetComponent<PolyIgnore>()&&!t.CompareTag("EditorOnly")&&(go.hideFlags&HideFlags.DontSaveInBuild)==0;
        }
        void Visit(Transform t)
        {
            if(ids.ContainsKey(t)||!VisibleInTree(t,live&&!RequiredBone(t)))return;
            if(t.parent&&templates.Contains(t.parent))templates.Add(t);
            ids[t]=live?LiveObjectIds.Get(t.gameObject,true):objects.Count+1;
            objects.Add(t);
            if(Standalone&&t.TryGetComponent<Animator>(out var animator)){
                RecoverHierarchy(animator);
                if(!scripts.UsesOverrides&&animator.runtimeAnimatorController&&!uniqueControllers.Add(animator.runtimeAnimatorController))
                    scripts.RequireControllers();
            }
            for(int i=0;i<t.childCount;i++)Visit(t.GetChild(i));
        }
        internal int Id(Transform t)=>t && ids.TryGetValue(t,out var id)?id:0;
#if UNITY_6000_4_OR_NEWER
        static bool HasSceneId(Component value)=>value.GetEntityId()!=EntityId.None;
#else
        static bool HasSceneId(Component value)=>value.GetInstanceID()>0;
#endif
#if UNITY_6000_7_OR_NEWER
        // Scripts, actors, shapes and constraints register independently.
        // A hierarchy move need not renumber the saved component.
        // Compare only IDs from the same scene. A prefab source ID belongs
        // to another file. Never use it as an instance's registration rank.
        static void SavedComponentOrder((Component instance,Scene scene,JObject row)[] slots,bool physics,
            Dictionary<Scene,Dictionary<Component,long>> resolved,BuildReport report,
            SavedOrder localIds)
        {
            if(slots.Length<2)return;
            var candidates=Enumerable.Range(0,slots.Length).Where(i=>{
                var item=slots[i];
                return item.instance && (physics?PlayerOrder.SpatialClass(item.instance)!=0:item.instance is MonoBehaviour) &&
                    !string.IsNullOrEmpty(item.scene.path) && item.scene==item.instance.gameObject.scene &&
                    !(resolved.TryGetValue(item.scene,out var ranks) && ranks!=null && ranks.ContainsKey(item.instance));
            }).GroupBy(i=>(scene:slots[i].scene,shape:slots[i].instance is Collider,joint:slots[i].instance is Joint))
                .Where(group=>group.Count()>1).ToArray();
            if(candidates.Length==0)return;
            var instances=candidates.SelectMany(group=>group).Select(i=>slots[i].instance).ToArray();
            var ids=new GlobalObjectId[instances.Length];
            GlobalObjectId.GetGlobalObjectIdsSlow(instances,ids);
            int offset=0;
            foreach(var group in candidates){
                var saved=new List<(int index,ulong fileId)>();
                foreach(int index in group){
                    var fileId=localIds.Local(slots[index].instance,ids[offset++],report);
                    if(fileId!=0)saved.Add((index,fileId));
                }
                // Unity writes a 3D class together, then orders that class by
                // local file ID. Reordering constraints changes solver results
                // even with identical initial transforms and body order.
                if(saved.GroupBy(x=>(PlayerOrder.ComponentClass(slots[x.index].instance),x.fileId)).Any(g=>g.Count()>1))continue;
                if(physics)report.sceneRankedPhysics+=saved.Count;
                else report.sceneRankedScripts+=saved.Count;
                var ordered=saved.OrderBy(x=>physics?PlayerOrder.SpatialClass(slots[x.index].instance):0)
                    .ThenBy(x=>x.fileId).Select(x=>slots[x.index]).ToArray();
                for(int i=0;i<saved.Count;i++)slots[saved[i].index]=ordered[i];
            }
        }
#endif
        // Explicit execution order takes precedence. Player ranks win over
        // saved script order. Preserve traversal for other slots on 6.4+.
        // EntityIds can change on every reload.
        internal static void RegistrationSequence(
            List<(Component instance,Scene scene,JObject row)> sceneScripts,
            List<(Component instance,Scene scene,JObject row)> scenePhysics,
            PlayerOrder player,BuildReport report,SavedOrder localIds=null)
        {
            var resolved=new Dictionary<Scene,Dictionary<Component,long>>();
#if UNITY_6000_7_OR_NEWER
            localIds??=new SavedOrder();
#endif
            void Rank(List<(Component instance,Scene scene,JObject row)> records,bool physics)
            {
#if UNITY_6000_4_OR_NEWER
                var slots=records.ToArray();
#else
                // Preserve the pre-EntityId Editor's script order on older projects.
                var slots=physics?records.ToArray():records.OrderBy(x=>x.instance.GetInstanceID()).ToArray();
#endif
                if(player!=null){
                    foreach(var group in Enumerable.Range(0,slots.Length).GroupBy(i=>slots[i].scene)){
                        if(!resolved.TryGetValue(group.Key,out var ranks))
                            resolved[group.Key]=ranks=player.Resolve(group.Key);
                        if(ranks==null)continue;
                        var matched=group.Where(i=>ranks.ContainsKey(slots[i].instance)).ToArray();
                        var ordered=matched.Select(i=>slots[i]).OrderBy(item=>ranks[item.instance]).ToArray();
                        for(int i=0;i<matched.Length;i++)slots[matched[i]]=ordered[i];
                        if(physics)report.playerRankedPhysics+=matched.Length;
                        else report.playerRankedScripts+=matched.Length;
                        if(matched.Length!=group.Count())
                            report.Warn("PS350",group.Key.path,"Matched "+matched.Length+" of "+group.Count()+
                                (physics?" physics components":" scripts")+" to the player scene. Check for duplicate root names or build-time hierarchy changes. "+
                                (physics?"Unmatched physics components keep their default order.":"Unmatched scripts keep their default tie-break order."));
                    }
                }
#if UNITY_6000_7_OR_NEWER
                SavedComponentOrder(slots,physics,resolved,report,localIds);
#endif
                for(int i=0;i<slots.Length;i++)slots[i].row["sequence"]=i+1;
            }
            Rank(sceneScripts,false);
            Rank(scenePhysics,true);
        }

        void CaptureLoaded()
        {
            if(Standalone){
                // CommonUsages constructs InternedString values from this
                // project's Input System package. Keep its static initializer.
                scripts.IncludeImplementation(typeof(UnityEngine.InputSystem.CommonUsages));
                foreach(var library in adapters.OfType<IPlayerLibrary>())library.Configure(this);
            }
            var scene=SceneManager.GetActiveScene();
            report.scene=scene.name;report.mode=options.mode.ToString();report.unity=Application.unityVersion;
            report.budgetBytes=options.Budget; report.packageId=options.packageId;
            report.textureLimit=assets.Limit;
            // Evaluate the installed UI package independently of the Editor.
            // The vertex-stream and text-limit rules changed in uGUI 2.7
            // when the legacy Graphic mesh callback was removed.
            if(typeof(Graphic).GetMethod("OnPopulateMesh",BindingFlags.NonPublic|BindingFlags.Instance,
                null,new[]{typeof(Mesh)},null)==null)data["ugui"]=27;
#if UNITY_6000_7_OR_NEWER
            // Physics changes include inactive actors, Slide on steep
            // surfaces and penetration inside scaled convex hulls.
            data["physicsVersion"]=67;
            data["mathVersion"]=67;
#endif
            // Managed EntityId methods read the backing field of the installed
            // CoreModule. Match its layout even when both Editors share an SDK.
            if(ScriptCompiler.WideEntityIds)
                data["entityBits"]=64;
            Canvas.ForceUpdateCanvases();
            CollectBones();
            if(live)
            {
                for(int i=0;i<SceneManager.sceneCount;i++)
                {
                    var loaded=SceneManager.GetSceneAt(i);
                    if(loaded.isLoaded)foreach(var go in loaded.GetRootGameObjects())Visit(go.transform);
                }
            }
            else foreach(var go in scene.GetRootGameObjects())Visit(go.transform);
            if(!live)CollectScenes(scene);
            data["v"]=1;
            Placement(data,scene,volume,camera);
            data["gravity"]=V(Physics.gravity);data["gravity2D"]=V(Physics2D.gravity);
            if(!Physics.queriesHitTriggers)data["queriesHitTriggers"]=false;
            if(Physics.queriesHitBackfaces)data["queriesHitBackfaces"]=true;
            data["skin2D"]=Physics2D.defaultContactOffset;
            if(!Physics2D.queriesHitTriggers)data["queriesHitTriggers2D"]=false;
            if(!Physics2D.queriesStartInColliders)data["queriesStartInColliders"]=false;
            var layers=new JObject();
            var allowed3D=new int[32];var allowed2D=new int[32];
            for(int i=0;i<32;i++)
            {
                string name=LayerMask.LayerToName(i);
                if(!string.IsNullOrEmpty(name))layers[name]=i;
                allowed2D[i]=Physics2D.GetLayerCollisionMask(i);
                for(int j=0;j<32;j++)if(!Physics.GetIgnoreLayerCollision(i,j))allowed3D[i]|=1<<j;
            }
            data["layers"]=layers;
            if(Standalone)
                data["tags"]=new JArray(new[]{"Untagged"}.Concat(UnityEditorInternal.InternalEditorUtility.tags).Distinct(StringComparer.Ordinal));
#if UNITY_6000_7_OR_NEWER
            // Rendering layers, physics layers and XRI interaction layers
            // are independent tables. Defined values are bit masks, not
            // sequential indices. Preserve gaps and custom layer names.
            data["renderingLayers"]=new JObject{
                {"names",new JArray(RenderingLayerMask.GetDefinedRenderingLayerNames())},
                {"values",new JArray(RenderingLayerMask.GetDefinedRenderingLayerValues())},
                {"last",RenderingLayerMask.GetLastDefinedRenderingLayerIndex()},
                {"count",RenderingLayerMask.GetRenderingLayerCount()},
                {"defaultMask",RenderingLayerMask.defaultRenderingLayerMask.value},
                {"mask",RenderingLayerMask.GetDefinedRenderingLayersCombinedMaskValue()}};
#endif
            if(allowed3D.Any(i=>i!=-1))data["matrix"]=new JArray(allowed3D);
            if(allowed2D.Any(i=>i!=-1))data["matrix2D"]=new JArray(allowed2D);
            data["nodes"]=new JArray();
            var nodes=(JArray)data["nodes"];
            int visited=0;
            void CapturePending()
            {
                while(visited<objects.Count)
                {
                    var t=objects[visited++];
                    try{nodes.Add(Node(t));}
                    catch(Exception e){report.Error("PS004",PathOf(t),e.GetType().Name+" "+e.Message);}
                }
                report.objects=nodes.Count;
            }
            CapturePending();
            // Compiling a reachable method can discover additional prefabs.
            // Visit those roots before the compiler exhausts its work list,
            // including scripts on prefabs that load another prefab.
            var extraAddresses=(options.addressableKeys??"").Split(new[]{';','\n','\r'},StringSplitOptions.RemoveEmptyEntries)
                .Select(s=>s.Trim()).Where(s=>s.Length>0).Distinct(StringComparer.Ordinal).ToArray();
            scripts.IncludeAddress=key=>{
                if(key!=null){
                    try{CaptureAddress(key);}
                    catch(Exception ex){report.Error("PS198",key,ex.Message);}
                }
                else if(extraAddresses.Length==0){
                    try{CaptureCatalog();}
                    catch(Exception ex){report.Error("PS198",scene.name,ex.Message+" Set Addressable keys to limit computed lookups.");}
                }
                CapturePending();
            };
            scripts.CaptureResource=(type,keys,all,test)=>{
                ResourceChoices(type,keys,all,test);
                CapturePending();
            };
            if(options.mode==BuildMode.Standalone)
            {
                foreach(var key in extraAddresses)scripts.IncludeAddress(key);
                CompleteDirectors();
                scripts.CapturePlayableClips=ExportPlayableClips;
                scripts.IncludeRenderers=()=>{CaptureRendererCatalog();CapturePending();};
                scripts.IncludeSpriteObjects=()=>{assets.SpriteObjects(ScriptableReference);CapturePending();};
                scripts.SliceSceneLoads=Standalone&&Bundled;
                // Binding an action asset can retain player methods (press,
                // tap, hold and registered interaction chains). Let those
                // callbacks participate in the same work list as scripts.
                program=scripts.Compile(()=>{
                    CompileUIActions();
                    if(DiscoverVolumeProfiles())CapturePending();
                    if(scripts.UsesProjectActions||inputs.data.Count!=0){
                        var project=UnityEngine.InputSystem.InputSystem.actions;
                        if(scripts.UsesProjectActions||inputs.References(project))
                            data["projectActions"]=inputs.Asset(project);
                    }
                    if(playerMaps.Count!=0||scripts.UsesInputUsers)data["inputUsers"]=true;
                    if(scripts.UsesBindingDetails||playerMaps.Count!=0||data["moduleInput"]!=null){
                        inputs.Details();
                        data["bindingDetails"]=true;
                    }
                });
                // A fixed or manually processed action must retain short presses
                // across render frames, including when it never calls QueueEvent.
                bool usesControls=scripts.UsesInput||scripts.UsesBindingDetails||inputs.data.Count!=0||data["moduleInput"]!=null||
                    data["readers"]!=null||data["onScreen"]!=null;
                bool motion=Standalone&&options.trackedMotion&&(usesControls||scripts.ReadsMotion);
                bool location=Standalone&&options.locationServices&&(usesControls||scripts.ReadsLocation);
                bool padMotion=Standalone&&options.bluetoothGamepad&&options.bluetoothMotion&&scripts.ReadsMotion;
                if((motion||location)&&usesControls||padMotion){
                    scripts.RequireSensors();
                    usesControls=true;
                }
                if(motion||location||scripts.ReadsMotion||scripts.ReadsLocation||scripts.ReadsPens||scripts.ReadsMouseDelta){
                    data["sensors"]=new JObject{{"motion",motion},{"location",location},
                        {"pen",scripts.ReadsPens},{"mouse",scripts.ReadsMouseDelta}};
                    if(location)
                        report.Warn("PS509",scene.name,"Location uses Snap Raw Location. Request permission in context, disclose network use and test permission denial on SPECS. Compass provides true heading only.");
                    else if(scripts.ReadsLocation&&Standalone)
                        report.Warn("PS509",scene.name,"Device location is off. Enable Location services for live position and true heading. Queued Input System events remain available.");
                    if(motion)
                        report.Warn("PS510",scene.name,"Motion uses tracked headset pose. Gravity, angular velocity and acceleration are estimates in the tracking frame. SPECS does not expose a raw IMU stream here.");
                    else if(scripts.ReadsMotion&&Standalone)
                        report.Warn("PS510",scene.name,"Headset motion is off. Enable tracked motion for pose estimates, or supply motion using an external controller or queued sensor events.");
                }
                if(options.bluetoothGamepad&&Standalone&&usesControls){
                    // The native session can deliver two button edges in a
                    // single frame. Share the replay/device event queue.
                    scripts.RequireEventQueue();
                    data["gameControllers"]=new JObject{{"motion",options.bluetoothMotion},{"touchpad",options.bluetoothTouchpad}};
                }
                if(usesControls&&
                    UnityEngine.InputSystem.InputSystem.settings.updateMode!=UnityEngine.InputSystem.InputSettings.UpdateMode.ProcessEventsInDynamicUpdate)
                    scripts.RequireEventQueue();
                if(scripts.loadSteps.Count!=0)data["loadSteps"]=scripts.loadSteps;
                if(scripts.renderSteps.Count!=0)data["renderSteps"]=scripts.renderSteps;
                if(report.apiUsageSlots!=null){
                    // Tie the map to this exact emitted program and slot order.
                    report.apiUsageId=Hash(System.Text.Encoding.UTF8.GetBytes(
                        report.packageId+"\n"+report.scene+"\n"+Guid.NewGuid().ToString("N")+"\n"+
                        Newtonsoft.Json.JsonConvert.SerializeObject(report.apiUsageSlots)+"\n"+
                        Newtonsoft.Json.JsonConvert.SerializeObject(report.apiUsageAssemblies)+"\n"+program));
                    data["apiUsage"]=new JObject{{"id",report.apiUsageId},{"slots",report.apiUsageSlots.Count},
                        {"frame",options.apiUsageFrame}};
                }
                if(scripts.UsesManagedResources){
                    try{data["managedResources"]=scripts.EmbeddedResources();}
                    catch(Exception e){report.Error("PS353","Embedded resources",e.Message);}
                }
                if(scripts.UsesAddresses)data["pointers"]=scripts.AddressLayouts();
                if(scripts.constantBlobs.Count!=0)data["constantBlobs"]=scripts.constantBlobs;
                if(scripts.UsesMemoryViews)data["memoryViews"]=true;
                if(scripts.imports!=null){
                    var api=scripts.imports;
                    report.nativeImports=api.calls.Count;
                    data["plugins"]=new JObject{{"calls",api.calls},{"native",api.required}};
                    scripts.MarshalLayouts((JObject)data["plugins"]);
                    if(api.required&&!report.Failed){
                        try{plugin=new NativePluginBuild(api,options);}
                        catch(Exception e){report.Error("PS351","Native plugins",e.Message);}
                    }
                }
                RegistrationSequence(sceneScripts,scenePhysics,options.preparedAssets?.Order,report,savedOrder);
                BakeHumanoids();
                BakeGenericAvatars();
                ExportAvatars();
                EnvironmentProfile();
                if(data["particleContacts"]!=null&&data["host"]?["quality"]==null)
                    data["particleRaycastBudget"]=QualitySettings.particleRaycastBudget;
                if(program.Contains("\"SortingLayer\"")||program.Contains("\"Rendering.SortingGroup\"")||program.Contains("sortingLayer"))SortingCatalog();
                if(scripts.UsesNavMesh)ExportNavigation(scene.name);
                if(scripts.UsesValueContracts)data["valueContracts"]=true;
                if(scripts.UsesComparisons)data["comparisons"]=true;
                if(scripts.UsesAnimator)data["animation"]=true;
                if(scripts.UsesAnimationHistory){
                    data["animationHistory"]=true;
                    report.Warn("PS517",scene.name,"Animator history stores sampled channels in RAM. Use bounded recordings on glasses. Playback skips scripts, events and IK callbacks and cannot rewind external simulation.");
                }
                if(scripts.UsesAnimationEvents)data["animationEvents"]=true;
                if(scripts.UsesAnimatorVisibility||data["animationCull"]!=null){
                    data["animationCull"]=true;
                    data["values"]=true;
                    data["clip"]=true;
                }
                if(scripts.UsesParticleVisibility||scripts.Creates("ParticleSystem")||data["particleCull"]!=null){
                    data["particleCull"]=true;
                    data["values"]=true;
                    data["clip"]=true;
                }
                if(scripts.UsesLegacyAnimation)data["legacyAnimation"]=true;
                if(scripts.UsesClipEdits)data["clipEdits"]=true;
                if(scripts.UsesClipPlayables)data["clipPlayables"]=true;
                if(scripts.UsesLines)Lines();
                if(scripts.UsesTrails)data["trails"]=true;
                if(scripts.BakesRibbons)data["ribbonMesh"]=true;
                if(scripts.UsesPlayables)data["playables"]=true;
                if(scripts.UsesAnimationJobs)data["animationJobs"]=true;
                if(scripts.UsesDirectors)data["directors"]=true;
                if(scripts.UsesInt64)data["i64"]=true;
                if(scripts.UsesIntegerTime)data["integerTime"]=true;
                if(scripts.UsesCore2D){
                    data["physicsCore2D"]=Core2DConfiguration();
                    if(!options.native)report.Error("PS494","Physics Core 2D","Enable the native backend for Unity.U2D.Physics.");
                }
                if(scripts.UsesHashes)data["hashes"]=true;
                if(scripts.UsesBundles){
                    data["bundles"]=true;
                    report.Warn("PS355",scene.name,"UnityFS uses a 32 MiB unpacked archive limit. Check target schemas, reachable asset types, scripts and disk-cache policy in Preview.");
                }
                if(scripts.UsesArchive){
                    if(!options.native)report.Error("PS354","Archive codecs","Enable the native backend for AssetBundles and Hash128 computation.");
                    data["archive"]=true;
                }
                if(scripts.UsesCloth&&data["fabric"]==null)FabricSettings();
                if(scripts.UsesToolkit)Toolkit();
                if(scripts.UsesTextFields)EnablePanelFields();
                if(scripts.UsesPanelSelection)data["panelSelection"]=true;
                if(scripts.UsesPanelIcons)data["panelIcons"]=true;
                if(scripts.UsesPanelMetrics)data["panelMetrics"]=true;
                if(scripts.UsesLists)EnableLists();
                if(scripts.UsesListDrag)data["listDrag"]=true;
                if(scripts.UsesTrees)data["trees"]=true;
                if(scripts.UsesColumns)data["columns"]=true;
                if(scripts.UsesScrollers)data["scrollers"]=true;
                if(scripts.UsesVoices)EnableVoices();
                if(scripts.UsesVoiceEffects&&options.includeAudio)CheckSoundEffects("AudioSource");
                if(scripts.UsesPanelMotion)data["panelMotion"]=true;
                if(scripts.UsesPanelTabs)data["panelTabs"]=true;
                if(scripts.UsesPanelPanes)data["panelPanes"]=true;
                if(scripts.UsesPanelGroups)data["panelGroups"]=true;
                if(scripts.UsesPanelMenus)data["panelMenus"]=true;
#if UNITY_6000_7_OR_NEWER
                else foreach(var defaults in pendingMenuStyles)defaults.Remove("$menu");
#endif
                if(scripts.UsesPanelPointers)data["panelPointers"]=true;
                if(scripts.UsesPanelWorld)data["panelWorld"]=true;
                if(scripts.UsesPanelNavigation)data["panelNavigation"]=true;
                if(scripts.UsesPanelViews)data["panelViews"]=true;
                if(scripts.UsesPanelClips)PanelClips();
                if(scripts.UsesPanelBackgrounds)data["panelBackgrounds"]=true;
                if(scripts.UsesPanelFilters)data["panelFilters"]=true;
                if(scripts.UsesPanelGrid)data["panelGrid"]=true;
                if(scripts.UsesPanelRanges)data["panelRanges"]=true;
                if(scripts.UsesPanelSurfaces)data["panelSurfaces"]=true;
                if(scripts.UsesPanelMaterials)data["panelMaterials"]=true;
                if(scripts.UsesStyleNames)Toolkit()["propertyIds"]=PanelPropertyIds();
                if(scripts.UsesPainter)data["painter"]=true;
                if(scripts.UsesPanelMeshes)data["panelMeshes"]=true;
                if(scripts.UsesPanelCurves)EnablePanelCurves();
                if(scripts.UsesPanelData)data["panelData"]=true;
                if(scripts.Localization!=null)data["localization"]=scripts.Localization;
                if(scripts.UsesPrimitives)CapturePrimitives();
                if(scripts.UsesImageNative){
                    if(!options.native)report.Error("PS466","Image conversion","Enable the native backend for LoadImage, image encoding, texture atlases and compression.");
                    data["imageNative"]=true;
                }
                if(scripts.UsesImageApi)data["imageAPI"]=true;
                if(scripts.UsesTextureAtlas)data["atlasAPI"]=true;
                if(scripts.UsesPixels){
                    data["pixels"]=true;
                    report.Warn("PS153",scene.name,"Readable textures keep their CPU bytes and mip levels within a 16 MiB working set. Apply uploads the base level as RGBA8. Check filtering and high dynamic range in Preview.");
                }
                if(scripts.Storage!=null)data["storage"]=scripts.Storage;
                if(scripts.UsesJson)data["jsonData"]=true;
                if(scripts.UsesVolumes){
                    data["volumes"]=true;
                    report.Warn("PS356",scene.name,"File APIs use virtual Lens paths. Persistent files and directory metadata share the Lens storage quota. Temporary files expire when the Lens closes.");
                }
                if(scripts.ReadsStreamingAssets)CaptureStreamingAssets();
                if(scripts.UsesCollections)data["collections"]=true;
                if(scripts.UsesBuffers)data["buffers"]=true;
                if(scripts.UsesArenas)data["arenas"]=true;
                if(scripts.UsesMeshBuffers)data["meshBuffers"]=true;
                if(scripts.UsesMeshData)data["meshData"]=true;
                if(scripts.UsesMeshAssembly)data["meshAssembly"]=true;
                if(scripts.UsesTables)data["tables"]=true;
                if(scripts.UsesBucketViews)data["bucketViews"]=true;
                if(scripts.UsesBitStorage)data["bitStorage"]=true;
                if(scripts.UsesNativeText)data["nativeText"]=true;
                if(scripts.UsesCollectionOps)data["collectionOps"]=true;
                if(scripts.UsesNativeStreams)data["nativeStreams"]=true;
                if(scripts.UsesUnsafeContainers)data["unsafeContainers"]=true;
                if(scripts.DataStreams!=null)data["dataStreams"]=scripts.DataStreams;
                if(scripts.UsesCanvasClipping)data["clip"]=true;
                if(scripts.Creates("UI.Mask")||scripts.Creates("UI.RectMask2D"))data["canvasMasks"]=true;
                if(scripts.Creates("EventSystems.EventSystem"))data["ui"]=true;
                if(scripts.Creates("UI.ScrollRect"))data["scroll"]=true;
                if(scripts.Creates("UI.Toggle")||scripts.Creates("UI.ToggleGroup")||scripts.Creates("UI.Dropdown"))
                    data["choices"]=true;
                if(scripts.Creates("UI.InputField"))data["keyboard"]=true;
                if(scripts.UsesGraphicMeshes){
                    data["graphicMeshes"]=data["layout"]=data["canvasApi"]=data["ui"]=true;
                }
                if(scripts.Creates("UI.Image")||scripts.Creates("UI.RawImage")){
                    data["pictures"]=true;
                    data["imagePart"]=assets.Quad(new Rect(-.5f,-.5f,1f,1f),Color.white)[0];
                }
                if(scripts.Creates("Canvas")||program.Contains("\"set_sortingOrder\"")||program.Contains("\"set_overrideSorting\"")||
                   program.Contains("\"set_sortingLayerID\"")||program.Contains("\"set_sortingLayerName\""))
                    data["canvasOrder"]=true;
                if(scripts.Creates("EventSystems.Physics2DRaycaster")||scripts.RaycasterEditsBlocking)data["queries2D"]=true;
                AddFallbackFonts();
                CaptureThemeMetrics();
                CaptureTypography(nodes);
                if(scripts.UsesRaycasters||program.Contains("\"UI.GraphicRaycaster\"")||program.Contains("\"EventSystems.BaseRaycaster\"")||
                   program.Contains("\"EventSystems.PhysicsRaycaster\"")||program.Contains("\"EventSystems.Physics2DRaycaster\""))
                    CaptureRaycasters(nodes);
                if(scripts.UsesFixedValues)data["fixedValues"]=true;
                if(scripts.UsesNativeSort)data["nativeSort"]=true;
                if(scripts.UsesManagedText){
                    data["managedText"]=true;
                    scripts.CaptureCharacterInfo(data);
                }
                if(scripts.UsesDecimal)data["decimal"]=true;
                if(scripts.UsesFontEngine)CaptureFontEngine();
                else if(data["panelMetrics"]!=null&&options.native)CaptureFontEngine(true);
                if(scripts.UsesTextCore)data["textCore"]=true;
                if(scripts.UsesScheduling)data["scheduling"]=true;
                if(scripts.UsesWorkQueue)data["workQueue"]=true;
                if(scripts.UsesExceptionFilters)data["exceptionFilters"]=true;
                if(scripts.CompressionSlots!=null)data["compression"]=scripts.CompressionSlots;
                if(scripts.UsesFileStreams)data["fileStreams"]=true;
                if(scripts.UsesTextConversion)data["textConversion"]=true;
                if(scripts.UsesLatin1)data["latin1BestFit"]=ScriptCompiler.Latin1BestFit();
                if(scripts.UsesTasks)data["tasks"]=true;
                if(scripts.UsesAwaitables)data["awaitables"]=true;
                if(scripts.UsesReadback)data["readback"]=true;
                if(scripts.UsesTransfers)data["transfers"]=true;
                if(scripts.UsesSpawn)data["spawn"]=true;
                if(scripts.UsesCivilTime)data["civilTime"]=scripts.DatePatterns();
                if(scripts.UsesNumbers)data["numbers"]=true;
                if(scripts.UsesExpressions)data["expressions"]=true;
                if(scripts.UsesRegex){
                    data["regex"]=true;
                    report.Warn("PS337","Regular expressions","The Lens uses a bounded interpreter. RegexOptions.Compiled does not generate machine code. Long searches can raise RegexMatchTimeoutException. CompileToAssembly is unavailable.");
                }
                if(scripts.UsesPlayerLoop){
                    JArray Describe(UnityEngine.LowLevel.PlayerLoopSystem item){
                        var list=new JArray(item.type==null?"":TypeKey(item.type));
                        if(item.subSystemList!=null)
                            foreach(var child in item.subSystemList)list.Add(Describe(child));
                        return list;
                    }
                    data["playerLoop"]=Describe(UnityEngine.LowLevel.PlayerLoop.GetDefaultPlayerLoop());
                }
                if(scripts.UsesSceneRandom||data["effectors2D"]!=null)data["sceneRandom"]=true;
                if(scripts.UsesWeb||movieUrls.Count>0)ConfigureRequests();
                if((scripts.UsesVideo||data["video"]!=null)&&!options.includeAudio)data["movieMute"]=true;
                if(scripts.UsesFiles&&data["textAssets"]==null)data["textAssets"]=new JArray();
                PackBinaryFiles();
                if(scripts.UsesHierarchy)data["hierarchy"]=true;
                if(scripts.UsesSortedQueries)data["orderedEntities"]=true;
                if(scripts.QueriesHierarchyStorage)data["hierarchyCapacity"]=true;
                if(scripts.UsesResourceIndex)data["resourceIndex"]=true;
                if(scripts.UsesAddressables&&data["addresses"]==null)data["addresses"]=new JArray();
                if(scripts.UsesJobs)data["jobs"]=true;
                if(scripts.UsesJobProducers)data["jobProducers"]=true;
                if(scripts.UsesTransformJobs)data["transformJobs"]=true;
                if(scripts.UsesParticleJobs)data["particleJobs"]=true;
                if(scripts.UsesNumerics)data["numerics"]=true;
                if(scripts.UsesRotations)data["rotations"]=true;
                if(scripts.UsesAffine)data["affine"]=true;
                if(scripts.UsesMathRandom)data["mathRandom"]=true;
                if(scripts.UsesNumericText)data["numericText"]=true;
                if(scripts.NumericHashes.Count>0)data["numericHashes"]=scripts.NumericHashes;
                if(scripts.UsesQueries2D)data["queries2D"]=true;
                if(scripts.UsesLocalPhysics)data["scenePhysics"]=true;
                if(scripts.UsesContactEvents)data["contactEvents"]=new JObject{
                    {"headerSize",Unity.Collections.LowLevel.Unsafe.UnsafeUtility.SizeOf<ContactPairHeader>()},
                    {"motion",scripts.UsesCollisionMotion},
                    {"modifySize",scripts.UsesContactEdits?Unity.Collections.LowLevel.Unsafe.UnsafeUtility.SizeOf<ModifiableContactPair>():0}};
                if(scripts.UsesImmediatePhysics)data["immediatePhysics"]=true;
                if(scripts.UsesPhysicsCommands)data["physicsCommands"]=data["sweeps"]=true;
                if(scripts.UsesShapes2D||program.Contains("\"CustomCollider2D\"")){
                    data["polygons"]=true;
                    data["shapes2D"]=true;
                    data["values"]=true;
                }
                if(scripts.UsesCharacters)data["characters"]=true;
                if(scripts.UsesValues)data["values"]=true;
                if(scripts.UsesHarmonics)data["harmonics"]=true;
                if(scripts.UsesSpans)data["spans"]=true;
                if(scripts.UsesRectArrays)data["rectArrays"]=true;
                if(scripts.UsesOrdering)data["ordering"]=true;
                if(scripts.UsesReaders)data["readers"]=true;
                if(scripts.UsesFilterLists||(bool?)data["xr"]?["filterLists"]==true){
                    data["xr"]??=new JObject();
                    data["xr"]["filterLists"]=true;
                    data["feedback"]=true;
                    data["reactive"]=true;
                }
                if(scripts.UsesFeedback)data["feedback"]=true;
                if(scripts.UsesReactive)data["reactive"]=true;
                if(scripts.UsesVideo)data["video"]=true;
                if(scripts.RenderHooks)data["renderHooks"]=true;
                if(scripts.ViewHistory)data["viewHistory"]=true;
                if(scripts.UsesCullingGroups)data["cullingGroups"]=true;
                if(scripts.PipelineHooks)data["pipelineHooks"]=true;
                CompleteVolumes();
                if(scripts.UsesFeatures){
                    data["features"]=true;
                    if(scripts.UsesCullingResults)data["cullingResults"]=new JObject{
                        ["lightStride"]=System.Runtime.InteropServices.Marshal.SizeOf<UnityEngine.Rendering.VisibleLight>(),
                        ["probeStride"]=System.Runtime.InteropServices.Marshal.SizeOf<UnityEngine.Rendering.VisibleReflectionProbe>()};
                    if(scripts.Compatibility)data["renderCompatibility"]=true;
                    if(scripts.UsesRendererLists&&scripts.UsesMotionFilters)data["filterMotion"]=true;
                }
                if(scripts.UsesFormats)data["graphicsFormats"]=scripts.FormatProfile();
                if(scripts.UsesXRDisplay){
                    data["xrDisplay"]=VirtualDisplay();
                    report.Warn("PS344",scene.name,"XRSettings describes the virtual Unity camera without an XR display. SPECS controls the physical viewer and stereo projection.");
                }
                if(scripts.UsesGraphPasses)data["graphPasses"]=true;
                if(scripts.UsesFullScreen){
                    // A serialized field can be captured before the compiler
                    // visits its first call site. Finalize after discovery.
                    foreach(var pair in standalonePasses)
                        CheckBlit(pair.Key,pair.Value.surface,pair.Value.path);
                    data["fullScreenPasses"]=true;
                    report.Warn("PS193",scene.name,"Use a measured full-screen triangle with one color target. Check pass order, variant inputs and texture orientation. Procedural meshes need explicit mesh data.");
                }
                if(scripts.UsesGraphicsFences)
                    report.Warn("PS505",scene.name,"The Lens graphics queue does not expose completion fences. SystemInfo.supportsGraphicsFence is false. Unity's unsupported-platform rules apply. Use readback completion to consume GPU results.");
                if(scripts.UsesRendererLists&&scripts.UsesRenderState||scripts.UsesImmediateGL){
                    data["listState"]=true;
                    // GL and procedural passes can select a depth comparison from a property block.
                    if(!scripts.DynamicDepth&&!scripts.UsesImmediateGL){
                        // With only authored Render Objects passes we know the
                        // complete set. A runtime RenderStateBlock needs all.
                        var depths=new SortedSet<int>();
                        if(data["featureSets"] is JArray sets)
                            foreach(var row in sets.OfType<JArray>())
                                foreach(var pass in row.OfType<JObject>())
                                    if(pass["state"]?["depthState"]?["compareFunction"] is JValue d)
                                        depths.Add((int)d);
                        data["depthComparisons"]=new JArray(depths);
                    }
                    if(scripts.UsesRendererLists&&scripts.UsesRenderState)report.Warn("PS449",scene.name,"Check renderer-list overrides in Preview. Use one color attachment, the first translated shader pass, symmetric stencil operations and standard depth comparisons. Custom blend equations need review.");
                }
                if(scripts.MissingPassTextures.Count>0)
                    report.Warn("PS446",scene.name,"URP does not expose these sampleable textures in a Lens: "+
                        string.Join(", ",scripts.MissingPassTextures)+". Check IsValid() before reading a texture. Use camera depth as an attachment only.");
                if(scripts.UsesCommands){
                    data["commands"]=true;
                    if(scripts.UsesImmediateGL&&data["primitives"]==null){
                        data["immediateGL"]=true;
                        report.Warn("PS497",scene.name,"GL draws use the virtual camera and a single material pass. Lines use one-pixel ribbons. Check the texture channels and depth test on the target display. Lens draws are submitted at frame end.");
                    }
                    if(scripts.UsesSpriteInstances)data["spriteInstances"]=true;
                    if(scripts.ReviewCommands)report.Warn("PS182",scene.name,"Command buffers run in order on the Lens frame, including async compute. Built-in light events replay command side effects per shadow pass. Native shadow textures and independent GPU queues are unavailable. Use explicit color textures. DrawMeshInstanced supports up to 1023 matrices per call. Use a single color attachment. Check shader passes, depth offsets and instance selection in Preview.");
                }
                if(scripts.UsesTargets){
                    data["hasDisplay"]=true;
                    data["targets"]=TargetProfile();
                    if(scripts.ReplacesShader){
                        if(UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline)data["scriptableCamera"]=true;
                        else{
                            assets.CaptureReplacementTags(scripts.ReplacementTags);
                            report.Warn("PS167",scene.name,"Camera replacement uses exported material properties and subshader tags. Use a mapped shader and a literal replacement tag. Compare custom passes on an explicit target.");
                        }
                    }
                    if(scripts.ReviewTargets)report.Warn("PS178",scene.name,"Lens color surfaces display the base level up to 1024 per edge. Texture copies and readback use the resident mip chain. Camera.Render schedules a draw at the end of the frame. Test the target format and camera passes in Preview.");
                }
                if(scripts.TargetReadback||scripts.UsesScreenCapture){
                    data["screenCapture"]=true;
                    report.Warn("PS179",scene.name,"Use a camera RenderTexture or the Game View panel for ReadPixels. ScreenCapture reads only Game View. Direct player loop and coroutine reads may suspend the game tick for rendering. The headset view is unavailable.");
                }
                if(scripts.CameraHints)report.Warn("PS180",scene.name,"Camera queries use Unity matrices. Shifted views resolve through a second texture. The tracked viewer controls stereo. Physical lens settings retain their values. Exposure, shutter blur and bokeh depend on the available rendering passes. Check custom clipping on animated geometry in Preview.");
                if(scripts.UsesLocomotion)data["locomotion"]=true;
                if(scripts.CreatesEnding("TunnelingVignetteController")||program.Contains("XR.Interaction.Toolkit.Locomotion.Comfort."))data["comfort"]=true;
                if(program.Contains("\"VFX.VisualEffect\"")||program.Contains("\"VFX.VisualEffectAsset\"")||
                    program.Contains("\"VFX.VFXManager\"")||scripts.Creates("VFX.VisualEffect"))GraphServices();
                LinkGraphSystems(scene.name);
                if(scripts.UsesConstraints)data["constraints"]=true;
                if(scripts.UsesGrid)data["grid"]=true;
                if(program.Contains("SpriteMask")||program.Contains("maskInteraction")||program.Contains("SpriteParams")){SortingCatalog();data["spriteMasks"]=true;}
                if(scripts.UsesParticleJobs||scripts.Creates("ParticleSystemForceField")||program.Contains("ParticleSystemForceField")||scripts.Creates("ParticleSystem")||program.Contains("ParticleSystem+")||program.Contains("\"ParticleSystem\"")||program.Contains("\"ParticleSystemRenderer\"")||
                    program.Contains("ParticlePhysicsExtensions")||program.Contains("ParticleCollisionEvent")){
                    data["particles"]=true;
                    data["curves"]=true;
                    data["particleApi"]=true;
                    data["particleStep"]=Time.maximumParticleDeltaTime;
                    ScriptedParticleModules(program);
                    if(program.Contains("ParticleSystem+CollisionModule")||program.Contains("\"get_collision\"")||
                        program.Contains("ParticlePhysicsExtensions")){
                        data["particleContacts"]=true;
                        data["queries2D"]=true;
                        data["sweeps"]=true;
                    }
                    if(program.Contains("\"get_noise\"")||program.Contains("ParticleSystem+NoiseModule")){
                        data["turbulence"]=true;
                        foreach(var pair in disabledNoise)ParticleNoise(pair.emitter,pair.system);
                    }
                }
                if(program.Contains("\"RectTransformUtility\"")||program.Contains("\"Canvas\"")||program.Contains("\"UI.CanvasScaler\"")||program.Contains("\"SetDirection\"")||
                    program.Contains("\"get_pressEventCamera\"")||program.Contains("\"get_enterEventCamera\"")||
                    program.Contains("\"GetPixelAdjustedRect\"")||program.Contains("\"UI.Slider\"")||
                    program.Contains("\"UI.Scrollbar\"")){
                    data["canvasApi"]=true;data["layout"]=true;data["ui"]=true;
                }
                if(scripts.UsesLayoutCallbacks||scripts.MeasuresLayout||program.Contains("\"RectTransform\"")||
                    program.Contains("\"RectOffset\"")||program.Contains("\"UI.Layout"))
                    data["layout"]=true;
                if(scripts.Creates("PolygonCollider2D")||program.Contains("\"PolygonCollider2D\"")||
                    program.Contains("_autoTiling\"")||scripts.BundleUsesClass(60))
                    data["polygonEdits"]=true;
                bool noise2=program.Contains("\"PerlinNoise\"");
                if(program.Contains("\"CorrelatedColorTemperatureToRGB\""))
                    data["colorTemperatures"]=ColorTemperatureSamples();
                if(noise2||program.Contains("\"PerlinNoise1D\""))data["noise"]=SampleNoise(noise2);
                if(scripts.BundleUsesClass(60)||scripts.BundleUsesClass(68)||scripts.BundleUsesClass(61)||
                    scripts.CreatesEnding("Collider2D")||program.Contains("\"PolygonCollider2D\"")||program.Contains("\"EdgeCollider2D\"")||
                    program.Contains("\"BoxCollider2D\"")||program.Contains("\"PhysicsScene2D\"")||program.Contains("\"Physics2D\"")&&program.Contains("\"Overlap"))
                    data["polygons"]=true;
                if(program.Contains("_autoTiling\"")){data["polygons"]=true;data["slices"]=true;}
                if(program.Contains("\"SphereCast")||program.Contains("\"CapsuleCast")||
                    program.Contains("\"BoxCast")||program.Contains("\"SweepTest"))data["sweeps"]=true;
                if(scripts.UsesTiles)Tiles();
                if(program.Contains("get_composite")||program.Contains("UsedByComposite")||program.Contains("usedByComposite")||program.Contains("set_composite"))
                    data["composites"]=true;
                if(scripts.UsesCurves)data["curves"]=true;
                if(scripts.spatialReads.Count>0&&(scripts.UsesQueries2D||program.Contains("\"Raycast")||data["sweeps"]!=null||
                    program.Contains("\"Overlap")||program.Contains("\"Check")))
                    data["spatialReads"]=scripts.spatialReads;
                data["types"]=scripts.types;
                data["init"]=scripts.initializers;
                data["statics"]=scripts.staticFields;
                data["symbols"]=scripts.symbols;
                if(program.Contains("\"Material\"")||program.Contains("\"Shader\"")||program.Contains("\"MaterialPropertyBlock\""))
                {
                    // Unity assigns property IDs within one Editor session. The
                    // standalone player resolves both names and numeric calls
                    // through its own table. Reserve positive IDs in catalog
                    // order and leave negative IDs for properties added at run time.
                    var properties=new JObject();
                    int propertyIndex=0;
                    foreach(string key in new[]{"_Color","_BaseColor","_MainTex","_BaseMap","_Metallic","_Smoothness","_Glossiness",
                        "_GlossMapScale","_BumpMap","_BumpScale","_MetallicGlossMap","_OcclusionMap","_OcclusionStrength",
                        "_EmissionMap","_EmissionColor","_AlphaClip","_Cutoff","_SmoothnessTextureChannel","_SpecularHighlights",
                        "_EnvironmentReflections","_SpecColor","_SpecGlossMap","_FadeCenter","_FadeScale","_FadeStart","_FadeSize",
                        "_NoiseScale","_NoiseStrength","_MainColor","_EdgeColor","_EdgeHighlightPower","_ThumbColor",
                        "_FingerColor_1","_FingerColor_2","_FingerColor_3","_FingerColor_4"})
                        properties.Add(key,++propertyIndex);
                    data["shaderProperties"]=properties;
                }
                if(scripts.UsesLightBar)
                    report.Warn("PS370","DualShock light bar","Lens GameControllerSession supports rumble but exposes no light bar output. Pair color cues with visual or audio feedback.");
                if(scripts.UsesKeyIndex){
                    var codes=Enum.GetValues(typeof(UnityEngine.InputSystem.Key)).Cast<UnityEngine.InputSystem.Key>();
                    var keys=new JObject();
                    foreach(var code in codes)keys[((int)code).ToString(System.Globalization.CultureInfo.InvariantCulture)]=code.ToString();
                    // Aliases such as LeftApple have no guaranteed ToString order.
                    foreach(var key in new[]{UnityEngine.InputSystem.Key.LeftMeta,UnityEngine.InputSystem.Key.RightMeta,
                        UnityEngine.InputSystem.Key.RightAlt}){
                        keys[((int)key).ToString(System.Globalization.CultureInfo.InvariantCulture)]=
                            key==UnityEngine.InputSystem.Key.RightAlt?"RightAlt":key==UnityEngine.InputSystem.Key.LeftMeta?"LeftMeta":"RightMeta";
                    }
                    data["keyNames"]=keys;
                }
                if(scripts.UsesKeyIndex||scripts.UsesKeyLabels){
                    // The logical keyboard uses the project's layout, independent
                    // of the developer's active hardware keyboard and language.
                    var layout=UnityEngine.InputSystem.InputSystem.LoadLayout<UnityEngine.InputSystem.Keyboard>();
                    var labels=new JObject();
                    foreach(var control in layout.controls){
                        var name=control.name.ToString();
                        if(string.IsNullOrEmpty(name)||name.Contains("/"))continue;
                        labels[name.ToLowerInvariant()]=new JArray(name,control.displayName??name,control.shortDisplayName);
                    }
                    data["keyLayout"]=labels;
                }
                if(scripts.UsesPlayerManager)data["playerManager"]=true;
                if(playerMaps.Count!=0||scripts.UsesPlayers||scripts.Creates("InputSystem.PlayerInput"))data["players"]=true;
                // Project actions and UI modules may add bindings at the end
                // of collection. Only request device metadata after that point.
                bool controlLookup=scripts.UsesInputPaths||scripts.UsesActionSetup||scripts.UsesRebinding||inputs.lookups;
                if(scripts.UsesInputLayouts||options.bluetoothGamepad||controlLookup){
                    var registrations=new JArray();
                    foreach(var key in UnityEngine.InputSystem.InputSystem.ListLayouts())
                        registrations.Add(new JArray(key,UnityEngine.InputSystem.InputSystem.GetNameOfBaseLayout(key)??""));
                    data["inputLayouts"]=registrations;
                }
                if(controlLookup)CollectControlPaths(scripts.UsesInputEvents);
                if(scripts.UsesInputEvents)data["inputEvents"]=new JObject{
                    ["history"]=scripts.UsesInputHistory,
                    ["streams"]=scripts.EventStreamSlots,
                    ["payloads"]=scripts.EventPayloads.Count==0?null:scripts.EventPayloads,
                    ["commands"]=scripts.InputCommands.Count==0?null:scripts.InputCommands,
                    ["observer"]=scripts.EventObserverSlot,
                    ["monitors"]=scripts.EventMonitorSlots,
                    ["platform"]=(int)(options.playerProfile==PlayerProfile.Mobile?RuntimePlatform.Android:RuntimePlatform.EmbeddedLinuxArm64)
                };
                if(scripts.UsesRebinding)data["rebind"]=true;
                if(scripts.UsesInputValues)data["inputValues"]=true;
                if(scripts.UsesActionParameters)data["actionParameters"]=true;
                if(scripts.UsesActionSetup)data["setupActions"]=true;
                if(scripts.UsesInputProcessors)data["inputProcessors"]=true;
                if(scripts.UsesInputComposites)data["inputComposites"]=true;
                if(scripts.UsesInputInteractions)data["inputInteractions"]=true;
                if(scripts.UsesActionJson){
                    // Ask the installed writer for both parts of its schema.
                    // A priority-bearing asset still uses file version 1.
                    const string probe=@"{""maps"":[{""name"":""Map"",""actions"":[{""name"":""Action""}]}]}";
                    var blank=UnityEngine.InputSystem.InputActionAsset.FromJson(probe);
                    try{
                        var json=JObject.Parse(blank.ToJson());
                        data["actionJson"]=json["version"]==null?0:json["maps"]?[0]?["actions"]?[0]?["priority"]==null?1:2;
                    }
                    finally{UnityEngine.Object.DestroyImmediate(blank);}
                }
                if(scripts.UsesPreferences)data["preferences"]=true;
                if(scripts.UsesMediaAccess)data["mediaAccess"]=true;
                if(scripts.UsesAR){
                    data["ar"]=new JObject{{"planes",scripts.UsesARPlanes},{"anchors",scripts.UsesARAnchors}};
                    if(scripts.UsesARRecords)data["ar"]["records"]=true;
                    if(scripts.UsesARCamera){
                        bool frames=Standalone&&options.cameraFrames;
                        if(scripts.UsesWebCam)data["ar"]["webcam"]=true;
                        data["ar"]["camera"]=frames?"local":"off";
                        if(frames)report.Warn("PS527",scene.name,"This build can request the world camera. Review sensor permissions and data handling. Preview can report no cameras. Test on SPECS.");
                        else report.Warn("PS526",scene.name,"Camera Frames is off. Camera APIs report no available sensor. Enable it in standalone settings only if this Lens needs camera data.");
                    }
                    if(scripts.UsesARPoints){
                        data["ar"]["points"]=true;
                        if(options.pointCloudConfidence){
                            data["ar"]["pointConfidence"]=true;
                            report.Warn("PS525",scene.name,"Point confidence uses experimental Lens APIs. Limit this build to private previews and disable Point Cloud Confidence before distribution.");
                        }
                        report.Warn("PS524",scene.name,"Point clouds require world tracking. Validate feature hits on SPECS and handle absent point identifiers or confidence values. Keep spatial data on the device.");
                    }
                    if(scripts.UsesARMeshes){
                        data["ar"]["meshes"]=true;
                        report.Warn("PS523",scene.name,"Scene reconstruction requires a readable Lens World Mesh. Verify support, scale and update cost on SPECS. Mesh density, bounded scanning and attribute availability are provider dependent.");
                    }
                    if(scripts.UsesARImages){
                        data["ar"]["images"]=true;
                        if(scripts.ReadsImageData)ImageData();
                        if(arImageLibraries.Count>0)data["ar"]["libraries"]=arImageLibraries;
                        report.Warn("PS507",scene.name,"Image tracking uses Lens markers. Print at the declared physical size and check detection, loss and alignment on SPECS.");
                    }
                    if(scripts.ARLayouts!=null)data["ar"]["layouts"]=scripts.ARLayouts;
                    if((scripts.UsesARPlanes||scripts.UsesARAnchors||scripts.UsesARImages||scripts.UsesARMeshes||scripts.UsesARPoints)&&
                        ((int?)data["xr"]?["trackedCamera"]!=0||(bool?)data["followCamera"]==true||
                         (bool?)data["followViewer"]==true||data["display"]!=null))
                        report.Warn("PS476",scene.name,"For world-locked placement, use a spatial scene with an enabled Tracked Pose Driver (Rotation And Position) on the main camera. Disable Follow Camera and Follow Viewer.");
                    if(scripts.UsesARPlanes||scripts.UsesARAnchors)
                        report.Warn("PS475",scene.name,"Check world scale, plane tracking and localization on SPECS. The Simulator cannot certify physical placement or restore a real saved location.");
                }
                if(scripts.UsesBindingDetails||scripts.UsesGuid||playerMaps.Count!=0)data["guids"]=true;
                if(scripts.UsesInput||scripts.UsesBindingDetails||data["moduleInput"]!=null||inputs.data.Count>0||data["readers"]!=null||data["onScreen"]!=null){
                    data["input"]=inputs.data;
                    if(scripts.UsesTouches||inputs.touches||data["onScreen"]!=null)data["touches"]=true;
                    data["inputSettings"]=ActionCatalog.Settings();
                }
                if((scripts.UsesHands||inputs.hands)&&data["xr"]==null)data["xr"]=new JObject{{"hands",true}};
                if((scripts.UsesAimDevice||inputs.aimDevice)&&data["xr"] is JObject handSettings)
                    handSettings["aimDevice"]=true;
                if(scripts.UsesXRDevices){
                    var tracking=(JObject)data["xr"];
                    tracking["devices"]=true;
                    if(scripts.UsesIntegratedInput){
                        tracking["integratedInput"]=true;
                        report.Warn("PS511",scene.name,"The SPECS XR input subsystem provides Device tracking origin. A measured floor, play boundary and eye tracking are unavailable. Recenter moves this experience only.");
                    }
                    if(scripts.UsesXRHistory)tracking["history"]=true;
                    if(scripts.UsesJointMotion)tracking["jointMotion"]=true;
                }
                if(scripts.UsesTextEvents)data["textEvents"]=true;
                if(scripts.UsesSoftInput){
                    data["keyboard"]=data["ui"]=true;
                    string targetNote=options.playerProfile==PlayerProfile.Mobile&&
                        report.playerTarget!=nameof(BuildTarget.Android)&&report.playerTarget!=nameof(BuildTarget.iOS)
                        ?" Check keyboard cancellation. The Mobile profile sets Application.platform at runtime. Select the Android script target for code inside UNITY_ANDROID."
                        :"";
                    report.Warn("PS334","Software keyboard","SPECS provides text, selection and edit callbacks. The floating keyboard has no screen rectangle. Appearance, correction and IME placement are host controlled."+targetNote);
                }
                if(scripts.UsesIMGUI){
                    data["guiSkin"]=ImmediateSkin();
                    data["imgui"]=assets.Quad(new Rect(-.5f,-.5f,1f,1f),Color.white)[0];
                    data["ui"]=true;data["values"]=true;
                    if(scripts.UsesGUIText)data["keyboard"]=true;
                    if(scripts.UsesTextLayout)data["textLayout"]=TextLayoutFaces();
                    if(scripts.UsesKeyEvents){
                        var table=new JObject();
                        foreach(var key in Enum.GetNames(typeof(KeyCode)).Concat(new[]{"page up","page down","pgup","pgdown","up","down","left","right",
                            "[enter]","[+]","[-]","[/]","[=]","[equals]","[esc]","[.]"}).Concat(Enumerable.Range(0,10).Select(i=>"["+i+"]"))){
                            var name=key.ToLowerInvariant();
                            var ev=UnityEngine.Event.KeyboardEvent(name);
                            table[name]=new JArray((int)ev.keyCode,(int)ev.character,(int)ev.modifiers);
                        }
                        data["eventKeys"]=table;
                    }
                    if(scripts.UsesCopyBuffer)report.Warn("PS336","GUIUtility.systemCopyBuffer",
                        "The text clipboard is private to this running Lens. Other apps and the system clipboard are inaccessible.");
                    report.Warn("PS231",scene.name,"OnGUI uses portable layout, input and repaint passes. Text metrics, skin appearance, window overlap and event timing can differ.");
                }
                if(scripts.UsesColliderMeshes)CaptureColliderMeshes2D();
                if(scripts.UsesTerrain||data["terrainData"]!=null)EnableTerrain();
                if(scripts.ReadsAlphaPages)CaptureAlphaPages();
                if(scripts.PaintsTerrain)CaptureTerrainPaint();
                if(scripts.UsesFoliage)data["foliage"]=true;
                if(scripts.UsesTerrainTargets)data["terrainTargets"]=TerrainTargetProfile();
                if(scripts.UsesMeshCooking)CaptureCollisionMeshes();
                // Auto skins can gain influences after a quality change. A draw
                // already reduced to one weight cannot reconstruct the others.
                if(scripts.ChangesSkinBudget&&nodes.Any(n=>(string)n["kind"]=="SkinnedMeshRenderer"&&
                    n["skin"]!=null&&n["skinQuality"]==null&&n["cloth"]==null))scripts.RetainSkinBudgets();
                if(scripts.UsesPropertyBindings)CapturePropertyBindings(nodes);
                if(scripts.UsesMeshes||editableMeshes.Count>0||data["terrainData"]!=null)EditableFilters(nodes);
                if(scripts.types["$primitive"]!=null)
                {
                    var primitives=new JObject();
                    var templates=new JObject();
                    foreach(PrimitiveType shape in Enum.GetValues(typeof(PrimitiveType)))
                    {
                        if(!scripts.NeedsPrimitive(shape))continue;
                        var go=GameObject.CreatePrimitive(shape);
                        try{
                            var key=((int)shape).ToString();
                            var mesh=go.GetComponent<MeshFilter>().sharedMesh;
                            primitives[key]=assets.MeshParts(mesh,go.GetComponent<MeshRenderer>().sharedMaterials,shape.ToString());
                            var template=new JObject{{"name",go.name}};
                            PhysicsState(template,go,shape.ToString());
                            templates[key]=template;
                            if(scripts.ReadsFilters){
                                data["primitiveMeshes"]??=new JObject();
                                data["primitiveMeshes"][((int)shape).ToString()]=EditableId(mesh,shape.ToString());
                            }
                        }
                        finally{Object.DestroyImmediate(go);}
                    }
                    data["primitives"]=primitives;
                    data["primitiveTemplates"]=templates;
                }
            }
            if(live&&liveMeshes.Count!=0)data["mutableMeshes"]??=editableMeshes;
            FinishTemplates();
            FinishStyles(scene.name);
            if(Standalone){SelectSolver2D();SelectSolver3D();}
            SceneData(scene);
            if(Standalone)foreach(var name in scripts.ShaderNames)CaptureShaderReference(Shader.Find(name),name);
            if(Standalone)CapturePanelVariants(program);
            CaptureLighting();
            foreach(var finalizer in adapters.OfType<ISceneFinalizer>())finalizer.Complete(this);
            FinalizeClips();
            if(!live)CheckObjectBudget(scene,nodes);
            if(!live&&nodes.Where((n,i)=>n["prefab"]==null&&objects[i].gameObject.activeInHierarchy)
                .Sum(n=>(n["shapes"] as JArray)?.Count(shape=>(bool?)shape["enabled"]!=false)??0)>65536)
                report.Error("PS123",scene.name,"More than 65,536 active collision shapes. Split the scene or reduce the collider count.");
            if(Standalone||live)CaptureImages(nodes);
            if(Standalone&&(program.Contains("drawMode")||program.Contains("tileMode")||program.Contains("adaptiveModeThreshold")||
                program.Contains("\"get_border\"")||program.Contains("\"SpriteRenderer\"")&&program.Contains("_size\"")))
                data["slices"]=true;
            if(data["tileCollision"]!=null)CaptureCellShapes(program.Contains("\"set_sprite\""),needsAlternateCells||program.Contains("\"set_useDelaunayMesh\""));
            if(assets.HasSpriteBlend||Standalone&&scripts.UsesSpriteBlend){
                data["spriteBlend"]=true;
                data["morphs"]=true;
            }
            if(Standalone&&scripts.UsesSpriteApi){
                data["spriteAPI"]=true;
                if(scripts.UsesSpriteStreams)data["spriteStreams"]=true;
                assets.SpriteDetails(scripts);
            }else if(data["slices"]!=null)assets.SpriteRects();
            if(Standalone&&(scripts.UsesSpriteStreams||assets.spriteColors)){
                data["spriteColors"]=true;
                if(QualitySettings.activeColorSpace==ColorSpace.Gamma)data["gammaSprites"]=true;
            }
            if(data["toolkit"]!=null)assets.PanelSprites();
            if(data["panelFilters"]!=null){
                data["hasDisplay"]=true;
#if UNITY_6000_7_OR_NEWER
                data["panelFilterDefs"]=FilterDefinitions();
#endif
            }
            if(Standalone)CaptureLegacyInput();
            if(Standalone&&data["hasDisplay"]!=null)
            {
                bool axes=(program.Contains("\"GetAxis\"")||program.Contains("\"GetAxisRaw\""))&&
                          (program.Contains("\"Horizontal\"")||program.Contains("\"Vertical\""));
                data["panelInput"]=new JObject{{"mode",options.screenControls.ToString()},
                    {"keys",new JArray(options.PanelKeys)},{"axes",axes}};
            }
            if(Standalone&&program.Contains("\"MaterialPropertyBlock\"")&&program.Contains("\"GetVector\"")&&
                QualitySettings.activeColorSpace==ColorSpace.Linear)data["blockLinear"]=true;
            if(Standalone&&scripts.UsesKeywordSpace){
                assets.IncludeKeywordSpace=true;
                data["keywordSpace"]=true;
            }
            if(Standalone&&(data["passMaterials"]!=null||scripts.UsesKeywordSpace||scripts.ReplacesShader||scripts.UsesRendererLists||program.Contains("\"Material\"")||program.Contains("\"Shader\""))){
                bool switches=scripts.UsesKeywordSpace||scripts.UsesRendererLists&&scripts.UsesRenderState||program.Contains("EnableKeyword")||program.Contains("DisableKeyword")||
                    program.Contains("set_shader")||program.Contains("CopyPropertiesFromMaterial");
                bool info=scripts.UsesShaderInfo;
                if(scripts.ShaderPassTags||scripts.UsesRendererLists&&scripts.UsesRenderState){
                    assets.IncludePassTags=true;
                    assets.CaptureReplacementTags(scripts.ReplacementTags);
                }
                assets.IncludeAttributes=scripts.ShaderAttributes;
                assets.IncludeMaterialLabels=scripts.MaterialLabels;
                bool matching=program.Contains("CopyMatchingPropertiesFromMaterial");
                bool values=matching||data["primitives"]!=null||report.callSites.Keys.Any(k=>k.StartsWith("UnityEngine.Material.Get",StringComparison.Ordinal));
                bool textures=matching||data["primitives"]!=null||report.callSites.Keys.Any(k=>k.StartsWith("UnityEngine.Material.GetTexture(",StringComparison.Ordinal));
                bool checksum=program.Contains("\"ComputeCRC\"");
                if(data["passMaterials"]!=null||scripts.ShaderNames.Count!=0||values||checksum||info||switches||data["compositors"]!=null||program.Contains("get_shader")||program.Contains("renderQueue")||
                    program.Contains("HasProperty")||program.Contains("IsKeywordEnabled")||
                    program.Contains("HasTexture")||program.Contains("HasColor")||program.Contains("HasFloat")||
                    program.Contains("HasVector")||program.Contains("HasInt")||program.Contains("\"Lerp\"")){
                    data["materialOps"]=true;
                    assets.VariantInputs(data,switches,info,program.Contains("\"Find\""),values,textures,checksum,LookupShaders());
                }
            }
            var shadows=nodes.Where(n=>((int?)n["light"]?["shadows"]??0)!=0).ToArray();
            if(scripts.UsesLightOverrides||nodes.Any(n=>n["light"]?["type"]?.Value<string>() is "Rectangle" or "Area" or "Disc" or "Tube" or "Pyramid" or "Box"))
                report.Warn("PS496","Lighting","Compare the light falloff in Preview. Forward lighting uses directional, cone and point sources. Area shapes use a point source. Bake state, physical units, culling overrides and shadow matrices remain script data.");
            bool canShadow=shadows.Length!=0||program.Contains("set_shadows");
            if(canShadow){
                data["sceneShadows"]=true;
                if(scripts.UsesCommands&&program.Contains("CommandBuffer")){
                    var asset=UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline;
                    if(asset)data["pipelineShadows"]=true;
                    else data["shadowCascades"]=Math.Max(1,QualitySettings.shadowCascades);
                }
                // Small scenes without quality APIs do not otherwise carry
                // the pipeline table. Keep a compact camera range for them.
                var pipeline=UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline;
                if(!pipeline)
                    data["shadowRange"]=QualitySettings.shadows==ShadowQuality.Disable?0f:QualitySettings.shadowDistance;
                else if(PropertyOrField(pipeline,"shadowDistance") is float distance&&float.IsFinite(distance)){
                    data["shadowRange"]=Mathf.Max(0,distance);
                    if(PropertyOrField(pipeline,"supportsMainLightShadows") is false)data["noMainShadows"]=true;
                    if(PropertyOrField(pipeline,"supportsAdditionalLightShadows") is false)data["noExtraShadows"]=true;
                }
                report.Warn("PS340","Lighting","The Lens uses one directional or spot shadow source. Verify shadow strength on receivers. Point shadows, bias, resolution and Unity cascade settings need review.");
            }
            if(Standalone)ExportReflections();
            if(Standalone&&(canShadow||data["volumeLighting"]!=null||scripts.UsesProbes||
                objects.Any(o=>o&&o.TryGetComponent<Renderer>(out var v)&&v.lightProbeUsage==UnityEngine.Rendering.LightProbeUsage.CustomProvided)||program.Contains("shadowCastingMode")||program.Contains("receiveShadows")||
                program.Contains("allowOcclusionWhenDynamic")||program.Contains("ProbeUsage"))){
                for(int i=0;i<nodes.Count;i++)if(objects[i]&&objects[i].TryGetComponent<Renderer>(out var r))
                    nodes[i]["renderFlags"]=new JArray((int)r.shadowCastingMode,r.receiveShadows,LegacySceneSettings.DynamicOcclusion(r),
                        (int)r.lightProbeUsage,(int)r.reflectionProbeUsage);
                if(program.Contains("ProbeUsage")||program.Contains("allowOcclusionWhenDynamic"))
                    report.Warn("PS326",scene.name,"Blend Probes uses baked SH at the probe anchor or bounds center. Use Custom Provided for per-instance SH and mixed light probe masks. Proxy volume textures and automatic Unity occlusion cells are unavailable.");
            }
            ForwardLighting(nodes);
            FinishLighting();
            FinishPanelShaders();
            if(Standalone)FinishCustomTargets();
            assets.FinishSurfaces();
            assets.ForwardNames(data);
            if(occlusionProfiles.Count>0&&
                (assets.meshes.Count>0||objects.Any(t=>t&&t.TryGetComponent<Renderer>(out _))||
                 program.Contains("\"DrawMesh")||program.Contains("\"RenderMesh")||program.Contains("\"CreatePrimitive\"")))
                report.Warn("PS329",scene.name,"URP ambient occlusion uses a depth approximation for game panels and explicit render textures on depth-capable devices. The spatial viewer, camera stacks and transparent objects do not reproduce the full URP pass. Check contact shading in Preview.");
            if(Standalone)FinishKernels();
            if(data["pixels"]!=null)assets.CapturePixelBlocks(data,scripts.UsesTextureReadback);
            if(scripts.PaintsTerrain)assets.CaptureLayerPixels(data,layerIds.Keys);
            if(scripts.ReadsSpriteMasks)assets.CaptureSpriteMasks(data);
            if(assets.cubeAtlases!=0){
                report.textures+=assets.cubeAtlases;
                report.Warn("PS452",scene.name,assets.cubeAtlases+(assets.cubeAtlases==1?" lighting atlas uses":" lighting atlases use")+" RGBM up to 32. Face size is capped at one quarter of the texture edge budget (16–256 pixels), and at 64 for the built-in environment. Readable cubemaps and GPU copy or readback paths keep separate face data.");
            }
            if(Standalone&&!live&&collisionMeshIds.Count>0)PackCollisionMeshes();
            if(Standalone&&!live&&editableIds.Count>0)PackEditableMeshes();
            int measuredWidth=cameraViewportWidth>0?cameraViewportWidth:panelViewportWidth;
            if(measuredWidth>0&&data["viewportWidth"]==null)data["viewportWidth"]=measuredWidth;
            data["meshes"]=assets.meshes;data["textures"]=assets.textures;
            if(assets.sprites.Count>0)data["sprites"]=assets.sprites;
            if(assets.textureInfo.Count>0)data["textureInfo"]=assets.textureInfo;
        }
        // Sample Unity's own periodic lattice at export. Each gradient has
        // two signed unit components. Encode them as one letter, and only
        // carry the first row if the project calls the 1D overload alone.
        static JObject SampleNoise(bool plane)
        {
            float origin=Mathf.PerlinNoise(0,0),gain=2*(Mathf.PerlinNoise(1.5f,0)-origin);
            var points=new char[plane?65536:256];
            int Direction(float n)=>1+Mathf.Clamp(Mathf.RoundToInt((n-origin)*64/gain),-1,1);
            for(int k=0;k<points.Length;k++){
                int x=k&255,y=k>>8;
                int dx=Direction(Mathf.PerlinNoise(x+1f/64,y));
                int dy=plane?Direction(Mathf.PerlinNoise(x,y+1f/64)):1;
                points[k]=(char)('A'+dx+dy*3);
            }
            return new JObject{{"origin",origin},{"gain",gain},{"points",new string(points)}};
        }
        readonly Dictionary<TextAsset,int> fileIds=new Dictionary<TextAsset,int>();
        // A binary asset can be much larger as escaped JSON text than the
        // raw payload. Emit one copy when the decoder is already required,
        // or when removing the strings pays for the shared decoder itself.
        void PackBinaryFiles()
        {
            if(!(data["textAssets"] is JArray rows))return;
            var files=rows.OfType<JObject>().Where(f=>f["raw"]!=null&&f["text"]!=null).ToArray();
            if(!scripts.UsesFileBytes&&files.Sum(f=>(long)((string)f["text"]).Length)<16384)return;
            data["fileBytes"]=true;
            foreach(var file in files)file.Remove("text");
        }

        JToken IncludeFile(TextAsset file)
        {
            // MonoScript also derives from TextAsset. Never embed Editor source.
            if(file.GetType()!=typeof(TextAsset))
                throw new NotSupportedException("Use imported text or binary data. Script assets cannot be bundled as text.");
            if(!fileIds.TryGetValue(file,out var id))
            {
                var rows=(JArray)(data["textAssets"]??(data["textAssets"]=new JArray()));
                fileIds[file]=id=rows.Count;
                // Preserve Unity's importer output, including its BOM handling.
                // UTF-8 files can be reconstructed losslessly from the string.
                string content=file.text;
                var bytes=file.bytes;
                var row=new JObject{{"name",file.name},{"text",content},{"size",bytes.Length}};
                if(!System.Text.Encoding.UTF8.GetBytes(content).SequenceEqual(bytes))
                    row["raw"]=Convert.ToBase64String(bytes);
                rows.Add(row);
            }
            return new JObject{{"$textAsset",id}};
        }
        void ResourceChoices(Type type,string[] keys,bool all,Type test)
        {
            if(keys==null||all&&keys.Contains(string.Empty)){
                Resource(type,null,all,test);
                return;
            }
            // Alternatives can describe mutually exclusive configurations
            // (including packages that look for optional settings). A miss
            // still yields null or an empty array in the player.
            int hits=0;
            foreach(var key in keys.OrderBy(x=>x,StringComparer.Ordinal)){
                ValidateResource(key);
                if(test!=null||keys.Length>1){
                    bool matches;
                    if(all)matches=Resources.LoadAll(key,type).Length!=0;
                    else{
                        var asset=Resources.Load(key,type);
                        matches=asset&&(test==null||test.IsInstanceOfType(asset));
                    }
                    if(!matches)continue;
                }
                Resource(type,key,all,test);
                hits++;
            }
            if(hits==0)report.Warn("PS226","Resources/"+string.Join(" | ",keys),
                "No matching "+(test??type).Name+" assets for these Resources paths.");
        }
        static void ValidateResource(string key)
        {
            if(string.IsNullOrWhiteSpace(key)||key.StartsWith("/",StringComparison.Ordinal)||
                key.Contains("\\")||key.Split('/').Any(p=>p==".."||p=="."||p.Length==0))
                throw new NotSupportedException("Use a non-empty relative Resources path with forward slashes.");
        }
        readonly HashSet<(Type,bool)> computedResources = new HashSet<(Type,bool)>();
        readonly HashSet<Type> resourceTests=new HashSet<Type>();
        void Resource(Type type,string key,bool all,Type test=null)
        {
            if(key==null||all&&key=="")
            {
                if(test!=null){
                    if(computedResources.Contains((type,all))||!resourceTests.Add(test))return;
                }else if(!computedResources.Add((type,all)))return;
                // Match the player's Resources roots, even for a computed
                // subfolder. Resolve each entry through Unity for subassets
                // and type filtering. Never embed Editor or absolute paths.
                var paths=new SortedSet<string>(StringComparer.Ordinal);
                foreach(var path in AssetDatabase.GetAllAssetPaths())
                {
                    int start=path.LastIndexOf("/Resources/",StringComparison.OrdinalIgnoreCase);
                    if(start<0||path.IndexOf("/Editor/",StringComparison.OrdinalIgnoreCase)>=0||
                        !path.StartsWith("Assets/",StringComparison.Ordinal)&&!path.StartsWith("Packages/",StringComparison.Ordinal)||
                        AssetDatabase.IsValidFolder(path))continue;
                    string stem=path.Substring(start+11);
                    int dot=stem.LastIndexOf('.');
                    if(dot>stem.LastIndexOf('/'))stem=stem.Substring(0,dot);
                    if(stem.Length>0)paths.Add(stem);
                }
                int hits=0;
                var leaves=all?new JArray():null;
                foreach(string candidate in paths){
                    if(test!=null){
                        // Loading as Object preserves Unity's main-asset choice.
                        // A typed load could instead select a matching subasset.
                        if(!test.IsInstanceOfType(Resources.Load(candidate,type)))continue;
                    }else if(all?Resources.LoadAll(candidate,type).Length==0:!Resources.Load(candidate,type))continue;
                    Resource(type,candidate,all,test);
                    leaves?.Add(candidate.ToLowerInvariant());
                    hits++;
                }
                if(hits>0)report.Warn("PS325","Resources/"+TypeKey(test??type),"A runtime path retains "+hits+" matching Resources entries. Use literal paths to reduce size.");
                if(all)data["resourceTrees"]??=new JObject();
                if(all)data["resourceTrees"][TypeKey(type)]=leaves;
                return;
            }
            ValidateResource(key);
            var resources=(JObject)data["resources"];
            if(resources==null){resources=new JObject();data["resources"]=resources;}
            var id=(all?"all:":"one:")+TypeKey(type)+"/"+key;
            if(test!=null||computedResources.Contains((type,all)))id=(all?"all:":"one:")+TypeKey(type)+"/"+key.ToLowerInvariant();
            if(resources[id]!=null)return;
            var label="Resources/"+key;
            if(all)
            {
                var items=Resources.LoadAll(key,type);
                if(items.Length>1024)throw new NotSupportedException("Split this Resources folder into groups of at most 1,024 assets.");
                resources[id]=new JArray(items.Select(x=>Reference(x,label)));
                if(items.Length==0)report.Warn("PS226",label,"Resources.LoadAll found no "+type.Name+" assets.");
            }
            else
            {
                var asset=Resources.Load(key,type);
                resources[id]=Reference(asset,label);
                if(!asset)report.Warn("PS226",label,"Resources.Load found no "+type.Name+" asset. The call returns null.");
            }
        }
        internal IReadOnlyList<Transform> Objects=>objects;
        static IEnumerable<Type> Owners(Type type)
        {
            for(var c=type;c!=typeof(MonoBehaviour)&&c!=null;c=c.BaseType)yield return c;
        }
        void Lines()
        {
            data["lines"]=true;
            data["curves"]=true;
            data["linearLines"]=QualitySettings.activeColorSpace==ColorSpace.Linear;
        }
        internal static JObject LineState(LineRenderer line)
        {
            if(line.positionCount>16384)throw new InvalidOperationException("LineRenderer exceeds 16384 points.");
            var points=new Vector3[line.positionCount];line.GetPositions(points);
            var widths=new JArray();var colors=new JArray();
            var curve=line.widthCurve;var gradient=line.colorGradient;
            // Keep endpoint samples for the Play to Lens wire format. The
            // renderer evaluates keys at the actual strip positions.
            widths.Add(curve.Evaluate(0));widths.Add(curve.Evaluate(1));
            colors.Add(V(gradient.Evaluate(0)));colors.Add(V(gradient.Evaluate(1)));
            return new JObject{{"points",new JArray(points.Select(V))},{"widths",widths},{"colors",colors},
                {"width",line.widthMultiplier},{"world",line.useWorldSpace},{"loop",line.loop},
                {"localZ",line.alignment==LineAlignment.TransformZ},{"tile",line.textureMode==LineTextureMode.Tile},
                {"mapping",(int)line.textureMode},{"texScale",V(line.textureScale)},
                {"curve",CurveData.Curve(curve)},{"ramp",CurveData.Ramp(gradient)},
                {"corners",line.numCornerVertices},{"caps",line.numCapVertices},
#if UNITY_6000_2_OR_NEWER
                {"activeColor",line.applyActiveColorSpace},
#endif
                {"lighting",line.generateLightingData},{"shadowBias",line.shadowBias}};
        }
        internal static JObject TrailState(TrailRenderer trail,bool capture=false)
        {
            var curve=trail.widthCurve;var ramp=trail.colorGradient;
            var points=new Vector3[capture?Math.Min(16384,trail.positionCount):0];
            if(points.Length>0)trail.GetPositions(points);
            return new JObject{
                {"points",new JArray(points.Select(V))},{"width",trail.widthMultiplier},
                {"widths",new JArray(curve.Evaluate(0),curve.Evaluate(1))},
                {"colors",new JArray(V(ramp.Evaluate(0)),V(ramp.Evaluate(1)))},
                {"localZ",trail.alignment==LineAlignment.TransformZ},{"world",true},
                {"mapping",(int)trail.textureMode},{"texScale",V(trail.textureScale)},
                {"curve",CurveData.Curve(curve)},{"ramp",CurveData.Ramp(ramp)},
                {"corners",trail.numCornerVertices},{"caps",trail.numCapVertices},
                {"shadowBias",trail.shadowBias},{"lighting",trail.generateLightingData},
#if UNITY_6000_2_OR_NEWER
                {"activeColor",trail.applyActiveColorSpace},
#endif
                {"trail",new JObject{{"time",trail.time},{"emitting",trail.emitting},
                    {"minVertexDistance",trail.minVertexDistance},{"autodestruct",trail.autodestruct},
                    {"stream",capture}}}
            };
        }
        internal JObject Node(Transform t)
        {
            var go=t.gameObject;var path=PathOf(t);
            var n=new JObject {
                {"id",Id(t)},{"parent",Id(t.parent)},{"name",go.name},{"active",go.activeSelf},
                {"p",V(t.localPosition)},{"q",V(t.localRotation)},{"s",V(t.localScale)},{"tag",go.tag},{"layer",go.layer}
            };
            // Player builds strip editor-only static flags. Baked lighting
            // and renderer batching are exported independently.
            if(!Standalone&&go.isStatic)n["isStatic"]=true;
            if(templates.Contains(t))n["prefab"]=true;
            else if(Bundled&&sceneIndices.TryGetValue(go.scene,out var index))n["scene"]=index;
            if(t is RectTransform rtSource){
                var rect=Measured(rtSource);
                n["rect"]=new JArray(rect.rect.xMin,rect.rect.yMin,rect.rect.width,rect.rect.height);
                if(rect!=rtSource)n["p"]=V(rect.localPosition);
            }
            if(go.TryGetComponent<PolyScreen>(out var panel)&&panel.isActiveAndEnabled&&!templates.Contains(t))
            {
                var selected=sceneCameras.TryGetValue(go.scene,out var primary)?primary:camera;
                if(!selected||selected.gameObject!=go)
                    report.Error("PS001",path,"Place PolyScreen on the scene's active main camera. Check the MainCamera tag, target texture and camera depth.");
            }
            if(Standalone&&go.TryGetComponent<PolyImagePass>(out var imagePass)&&imagePass.isActiveAndEnabled&&!templates.Contains(t))
                CaptureImagePass(imagePass,path);
            if(go.TryGetComponent<Canvas>(out var canvas)&&canvas.isRootCanvas&&canvas.renderMode!=RenderMode.WorldSpace)
            {
                var rt=Measured((RectTransform)t);
                float units=1.0f/Mathf.Max(1,rt.rect.width);
                var view=sceneCameras.TryGetValue(go.scene,out var local)?local:camera;
                n["p"]=V(view?view.transform.position+view.transform.forward*1.6f:Vector3.zero);
                n["q"]=V(view?view.transform.rotation:Quaternion.identity);
                n["s"]=V(Vector3.one*units);
                n["screenCanvas"]=new JArray(rt.rect.width,rt.rect.height);
                if(Standalone&&(rt.rect.width<=0||rt.rect.height<=0))
                    data["canvasApi"]=data["layout"]=data["ui"]=true;
                if(Standalone&&canvas.renderMode==RenderMode.ScreenSpaceCamera&&!templates.Contains(t)&&
                   cameraViewportWidth==0&&canvas.pixelRect.width>=1){
                    // The camera canvas uses the same logical display as
                    // Screen and input. A texture camera has its own resolution.
                    // Give a root overlay, if present, the final say.
                    var uiCamera=canvas.worldCamera;
                    if(!uiCamera||!uiCamera.targetTexture&&uiCamera.rect==new Rect(0,0,1,1))
                        cameraViewportWidth=Mathf.Clamp(Mathf.RoundToInt(canvas.pixelRect.width),1,32768);
                }
                if(Standalone&&canvas.renderMode==RenderMode.ScreenSpaceOverlay){
                    // The physical panel belongs to Lens presentation. Keep
                    // the logical Unity game view separate for scripts and
                    // input. Use the authored canvas resolution when known.
                    data["canvasApi"]=true;
                    n["overlay"]=true;
                    if(data["viewportWidth"]==null&&canvas.pixelRect.width>=1)
                        data["viewportWidth"]=Mathf.Clamp(Mathf.RoundToInt(canvas.pixelRect.width),1,32768);
                }
                report.Warn("PS110",path,"The screen Canvas is displayed on a world panel. Use a world-space Canvas for physical sizing.");
            }
            CaptureSorting(go,n);
            if(Standalone&&go.TryGetComponent<MeshFilter>(out _))n["filter"]=true;
            if(go.TryGetComponent<Renderer>(out var renderer))
            {
                if(renderer is SpriteRenderer||renderer is UnityEngine.Tilemaps.TilemapRenderer||renderer.sortingLayerID!=0)SortingCatalog();
                if(Standalone){
                    // forceRenderingOff and SetShaderUserValue are transient.
                    // The player starts fresh after loading a saved scene.
                    if(renderer.rendererPriority!=0)n["rendererPriority"]=renderer.rendererPriority;
                    if(renderer.forceMeshLod!=-1)n["forceMeshLod"]=renderer.forceMeshLod;
                    if(renderer.meshLodSelectionBias!=0)n["meshLodSelectionBias"]=renderer.meshLodSelectionBias;
                    if(renderer.motionVectorGenerationMode!=MotionVectorGenerationMode.Object)
                        n["motionVectorGenerationMode"]=(int)renderer.motionVectorGenerationMode;
                    if(renderer.staticShadowCaster)n["staticShadowCaster"]=true;
                    if(renderer.lightProbeProxyVolumeOverride)
                        n["probeOverride"]=Id(renderer.lightProbeProxyVolumeOverride.transform);
                    if(renderer.renderingLayerMask!=1)n["renderingLayerMask"]=renderer.renderingLayerMask;
                    if(renderer.isPartOfStaticBatch)n["staticBatch"]=true;
                    if(renderer is MeshRenderer or SkinnedMeshRenderer or LineRenderer or TrailRenderer){
                        // Slot count belongs to the renderer. It need not match
                        // the number of submeshes or exported geometry chunks.
                        var slots=renderer.sharedMaterials;
                        n["materialCount"]=slots.Length;
                        JArray missing=null;
                        for(int i=0;i<slots.Length;i++)if(!slots[i])(missing??=new JArray()).Add(i);
                        if(missing!=null)n["nullMaterials"]=missing;
                    }
                    if(IsPlanarSurface(renderer))n["lit2D"]=true;
                    CapturePanelShader(renderer,n,path);
                    CaptureSpatialShader(renderer,path);
                }
                if(renderer.probeAnchor)n["probeAnchor"]=Id(renderer.probeAnchor);
                if(renderer.lightmapIndex!=-1)n["lightmapIndex"]=renderer.lightmapIndex;
                // Preserve serialized Enlighten data on Unity versions where
                // the deprecated Renderer accessors are still available.
#pragma warning disable CS0618
                int realtimeIndex=renderer.realtimeLightmapIndex;
                var realtime=renderer.realtimeLightmapScaleOffset;
#pragma warning restore CS0618
                if(realtimeIndex!=-1)n["realtimeLightmapIndex"]=realtimeIndex;
                if(realtime!=new Vector4(1,1,0,0))n["realLightmapST"]=new JArray(realtime.x,realtime.y,realtime.z,realtime.w);
                var atlas=renderer.lightmapScaleOffset;
                if(atlas!=new Vector4(1,1,0,0))n["lightmapST"]=new JArray(atlas.x,atlas.y,atlas.z,atlas.w);
                n["visible"]=renderer.enabled;
                if(renderer.sortingOrder!=0)n["order"]=renderer.sortingOrder;
                if(renderer.sortingLayerID!=0)n["sortLayer"]=SortingLayer.GetLayerValueFromID(renderer.sortingLayerID);
                if(renderer is SpriteRenderer||renderer is MeshRenderer||renderer is SkinnedMeshRenderer)
                    n["bounds"]=new JObject{{"center",V(renderer.localBounds.center)},{"size",V(renderer.localBounds.size)}};
            }
            if(go.TryGetComponent<TextMesh>(out var txt))
                Label(n,txt.text,txt.color,txt.characterSize*(txt.fontSize>0?txt.fontSize:14)*.1f,"TextMesh");
            else if(!Standalone&&go.TryGetComponent<TMP_Text>(out var tmp)&&!CustomGeometry(tmp))
                Label(n,tmp.text,tmp.color,tmp.fontSize*(tmp is TextMeshPro?.1f:1f),"TMPro.TMP_Text");
            else if(go.TryGetComponent<Text>(out var ui))
                Label(n,ui.text,ui.color,ui.fontSize,"UI.Text");
            else if(go.TryGetComponent<Image>(out var image))
            {
                n["parts"]=assets.Quad(Measured(image.rectTransform).rect,image.color,image.overrideSprite);
                n["kind"]="UI.Image";n["visible"]=image.enabled;

            }
            else if(go.TryGetComponent<UnityEngine.Tilemaps.Tilemap>(out var tilemap))
                CaptureTiles(n,tilemap,renderer as UnityEngine.Tilemaps.TilemapRenderer,path);
            else if(renderer is SpriteMask stencil)
            {
                SortingCatalog();
                data["spriteMasks"]=true;
                n["kind"]="SpriteMask";
                n["parts"]=assets.SpriteParts(stencil.sprite,new Color(1,1,1,stencil.alphaCutoff));
                n["sprite"]=assets.SpriteId(stencil.sprite);
                n["stencil"]=new JObject{
                    {"isCustomRangeActive",stencil.isCustomRangeActive},
                    {"frontSortingLayerID",stencil.frontSortingLayerID},{"frontSortingOrder",stencil.frontSortingOrder},
                    {"backSortingLayerID",stencil.backSortingLayerID},{"backSortingOrder",stencil.backSortingOrder},
                    {"alphaCutoff",stencil.alphaCutoff}};
                if(stencil.sprite==null)report.Warn("PS169",path,"Sprite mask needs an explicit sprite. Renderer-sourced masks have no stencil coverage.");
            }
            else if(renderer is SpriteRenderer sr)
            {
                if(sr.maskInteraction!=SpriteMaskInteraction.None){
                    n["maskInteraction"]=(int)sr.maskInteraction;
                    data["spriteMasks"]=true;
                }
                if(sr.drawMode!=SpriteDrawMode.Simple||live){
                    n["slice"]=new JArray((int)sr.drawMode,sr.size.x,sr.size.y,(int)sr.tileMode,sr.adaptiveModeThreshold);
                    data["slices"]=true;
                }
                if(sr.drawMode!=SpriteDrawMode.Simple&&sr.sprite){
                    var sp=sr.sprite;
                    var border=sp.border;
                    var tile=new Vector2(sp.rect.width-border.x-border.z,sp.rect.height-border.y-border.w);
                    if(sp.packed&&sp.packingRotation!=SpritePackingRotation.None||sp.GetBindPoses().Length>0)
                        report.Warn("PS126",path,"Use full-rect, unrotated and unskinned atlas entries for nine-slice sprites.");
                    if(sr.drawMode==SpriteDrawMode.Tiled){
                        float nx=Mathf.Ceil(Mathf.Max(0,sr.size.x*sp.pixelsPerUnit-border.x-border.z)/Mathf.Max(1,tile.x));
                        float ny=Mathf.Ceil(Mathf.Max(0,sr.size.y*sp.pixelsPerUnit-border.y-border.w)/Mathf.Max(1,tile.y));
                        if((nx+2)*(ny+2)>16383)
                            report.Warn("PS126",path,"Very large tiled sprites stretch the center to stay under 16,384 quads.");
                    }
                }
                n["kind"]="SpriteRenderer";n["parts"]=assets.SpriteParts(sr.sprite,sr.color);
                n["sprite"]=assets.SpriteId(sr.sprite);
#if UNITY_6000_7_OR_NEWER
                if(sr.sprite&&sr.sprite.blendShapeCount>0)
                    n["spriteWeights"]=new JArray(Enumerable.Range(0,sr.sprite.blendShapeCount).Select(sr.GetBlendShapeWeight));
#endif
                SpriteRig(n,sr,path);
                if(sr.spriteSortPoint==SpriteSortPoint.Pivot)n["sortPivot"]=true;
                n["flipX"]=sr.flipX;n["flipY"]=sr.flipY;n["order"]=sr.sortingOrder;
            }
            else if(renderer is SkinnedMeshRenderer sk){
                if(!sk.skinnedMotionVectors)n["skinMotion"]=false;
                if(sk.forceMatrixRecalculationPerRender)n["skinForce"]=true;
                if(sk.vertexBufferTarget!=GraphicsBuffer.Target.Vertex)n["skinTarget"]=(int)sk.vertexBufferTarget;
                if(sk.sharedMesh)Skin(n,sk,path);
                else{
                    n["kind"]="SkinnedMeshRenderer";
                    var surfaces=new JArray();
                    foreach(var mat in sk.sharedMaterials)surfaces.Add(assets.Surface(mat,path));
                    if(surfaces.Count==0)surfaces.Add(assets.Surface(null,path));
                    n["parts"]=surfaces;
                    if(sk.quality!=SkinQuality.Auto)n["skinQuality"]=(int)sk.quality;
                    if(sk.updateWhenOffscreen)n["updateOffscreen"]=true;
                    var bones=sk.bones.Select(b=>Id(b)).ToArray();
                    if(bones.Length>0||sk.rootBone)n["skin"]=new JObject{
                        {"bones",new JArray(bones)},{"root",Id(sk.rootBone)}};
                }
            }
            else if(renderer is MeshRenderer mr)
            {
                go.TryGetComponent<MeshFilter>(out var mf);
                n["kind"]="MeshRenderer";
                var carrier=views.Any(view=>view.Replaces(mr));
                if(Standalone){
                    if(mr.subMeshStartIndex!=0)n["subMeshStart"]=mr.subMeshStartIndex;
                }
                bool meshLevels=Standalone&&!carrier&&mf&&mf.sharedMesh&&mf.sharedMesh.lodCount>1;
                if(meshLevels)scripts.MeshLevelSelection();
                bool editableLive=live&&!carrier&&mf&&mf.sharedMesh&&
                    (!EditorUtility.IsPersistent(mf.sharedMesh)||mr.additionalVertexStreams);
                if(live&&!carrier&&mf){
                    if(mf.sharedMesh&&(editableLive||mf.sharedMesh.isReadable)){
                        n["filter"]=true;
                        n["liveFilter"]=liveMeshes.Track(mf.sharedMesh);
                    }
                    if(mr.additionalVertexStreams)n["liveStream"]=liveMeshes.Track(mr.additionalVertexStreams);
                }
                if(carrier){
                    n["parts"]=new JArray();
                    n["viewEffect"]=true;
                    if(live)liveCarriers.Add(LiveObjectIds.Get(go));
                }
                else if(!mf||(Standalone||live)&&(!mf.sharedMesh||mr.additionalVertexStreams||editableLive||meshLevels)){
                    // A renderer owns its override, never the shared filter asset.
                    // Preserve both original vertex orderings. Static draw chunks
                    // may be split or renumbered, so avoid exporting a third copy.
                    if(Standalone&&mr.additionalVertexStreams||editableLive||meshLevels){
                        if(mr.additionalVertexStreams)n["vertexStream"]=EditableId(mr.additionalVertexStreams,path);
                        if(mf&&mf.sharedMesh)n["filterMesh"]=EditableId(mf.sharedMesh,path);
                    }
                    // A procedural author often assigns the mesh in Start.
                    var materials=mr.sharedMaterials;
                    var parts=new JArray();
                    foreach(var mat in materials)parts.Add(assets.Surface(mat,path));
                    if(parts.Count==0)parts.Add(assets.Surface(null,path));
                    n["parts"]=parts;
                }
                else n["parts"]=assets.MeshParts(mf.sharedMesh,mr.sharedMaterials,path);
            }
            else if(renderer is TrailRenderer trail)
            {
                n["kind"]="TrailRenderer";n["line"]=TrailState(trail,live);
                n["parts"]=RibbonSurfaces(trail,n,path);
                Lines();data["trails"]=true;
                if(trail.maskInteraction!=SpriteMaskInteraction.None){
                    n["maskInteraction"]=(int)trail.maskInteraction;data["spriteMasks"]=true;
                }
                if(trail.numCornerVertices>256||trail.numCapVertices>256||trail.generateLightingData||trail.textureMode==LineTextureMode.Static)
                    report.Warn("PS113",path,"Check trail normals and Static UVs during motion. Each strip has a 65,535 vertex limit.");
            }
            else if(renderer is LineRenderer line)
            {
                if(line.positionCount>16384)
                    report.Error("PS140",path,"Split the line into at most 16384 points per renderer.");
                else {
                    n["kind"]="LineRenderer";n["line"]=LineState(line);
                    n["parts"]=RibbonSurfaces(line,n,path);
                    Lines();
                    if(line.maskInteraction!=SpriteMaskInteraction.None){
                        n["maskInteraction"]=(int)line.maskInteraction;
                        data["spriteMasks"]=true;
                    }
                    long pairs=line.positionCount+(line.loop?1:0);
                    long vertices=2*pairs+2*Math.Max(pairs-2+(line.loop?1:0),0)*line.numCornerVertices+
                        (!line.loop&&line.numCapVertices>0?2L*(line.numCapVertices+3L):0);
                    if(vertices>65535||line.numCornerVertices>256||line.numCapVertices>256||
                       line.generateLightingData||line.textureMode==LineTextureMode.Static)
                        report.Warn("PS113",path,"Compare line lighting at sharp turns. Extra cap and corner segments are reduced above 256 per join or 65535 vertices per renderer.");
                }
            }
            else if(go.TryGetComponent<UnityEngine.VFX.VisualEffect>(out var graph))Graph(n,graph,path);
            else if(go.TryGetComponent<ParticleSystem>(out var fx))Particles(n,fx,renderer as ParticleSystemRenderer,path);
#if UNITY_6000_7_OR_NEWER
            else if(renderer is UnityEngine.UIElements.PanelRenderer panelRenderer)CapturePanelRenderer(n,panelRenderer,path);
#endif
            else if(renderer)report.Warn("PS114",path,renderer.GetType().Name+" has no visual binding.");
            if(n["viewEffect"]==null&&(renderer is MeshRenderer||renderer is SkinnedMeshRenderer))assets.CaptureBlocks(n,renderer);
            if(go.TryGetComponent<Grid>(out var grid)){
                data["grid"]=true;
                n["grid"]=new JObject{{"cellSize",V(grid.cellSize)},{"cellGap",V(grid.cellGap)},
                    {"cellLayout",(int)grid.cellLayout},{"cellSwizzle",(int)grid.cellSwizzle},{"enabled",grid.enabled}};
            }
            if(Standalone&&go.TryGetComponent<ParticleSystemForceField>(out var particleField))ParticleField(n,particleField);
            if(Standalone&&go.TryGetComponent<Skybox>(out var skyOverride)){
                skyComponents=true;
                n["skybox"]=new JObject{{"enabled",skyOverride.enabled},
                    {"material",skyOverride.material?Reference(skyOverride.material,path+"/Skybox.material"):null}};
            }
            if(Standalone&&go.TryGetComponent<ReflectionProbe>(out var probe))CaptureReflection(probe,n);
            if(go.TryGetComponent<Light>(out var light))CaptureLight(n,light);
                if(Standalone&&go.TryGetComponent<AudioListener>(out var listener))
                n["listener"]=new JObject{{"enabled",listener.enabled}};
            if(go.TryGetComponent<AudioSource>(out _))
            {
                if(live)report.Warn("PS115",path,"Live preview plays audio on the Unity host.");
                else if(Standalone||options.includeAudio)CaptureSounds(go,n,path);
            }
            if(go.TryGetComponent<Camera>(out var cam)){
                n["camera"]=true;
                var settings=new JObject{{"size",cam.orthographicSize},{"ortho",cam.orthographic},{"aspect",ProjectionAspect(cam,volume)},
                    {"fov",cam.fieldOfView},{"physical",cam.usePhysicalProperties},{"near",cam.nearClipPlane},{"far",cam.farClipPlane},{"mask",cam.cullingMask},
                    {"clear",V(cam.backgroundColor)},{"color",cam.clearFlags==CameraClearFlags.SolidColor},{"enabled",cam.enabled}};
                if(cam.targetTexture){
                    settings["target"]=assets.TextureId(cam.targetTexture);
                    data["hasDisplay"]=true;
                }
                CameraSettings(cam,settings);
                CaptureCameraStack(cam,n,path);
                CapturePixelCamera(cam,n,path);
                SortDistance(cam,settings);
                n["projection"]=settings;
            }
            CaptureUI(n,go,path);
            PhysicsState(n,go,path);
            if(Standalone)Effectors(n,go);
            AnimationState(n,go,path);
            var attached=go.GetComponents<Component>();
            if(Standalone)scripts.SceneComponents(n,attached);
            if(Standalone&&options.drawGizmos&&Selection.Contains(go))n["selected"]=true;
            for(int componentIndex=0;componentIndex<attached.Length;componentIndex++)
            {
                var c=attached[componentIndex];
                if(!c){
#if UNITY_6000_7_OR_NEWER
                    if(RetiredModule.Covered(go,componentIndex)){
                        report.Warn("PS479",path,"Unity removed TouchInputModule. Using the enabled UI input module on this EventSystem.");
                        continue;
                    }
#endif
                    if(options.mode==BuildMode.Standalone)report.Error("PS200",path,"Missing component or MonoBehaviour script.");
                    else report.Warn("PS200",path,"Missing component or MonoBehaviour script.");
                    continue;
                }
                var type=c.GetType();
                if(c is ArticulationBody articulation){
                    if(Standalone)CaptureLink(n,articulation,path);
                    continue;
                }
                if(c is Cloth){
                    if(Standalone&&n["cloth"]==null)report.Error("PS358",path,"Cloth needs a valid SkinnedMeshRenderer and a triangulated mesh.");
                    else if(live)report.Warn("PS359",path,"Live preview shows skin poses. Use a standalone Simulator or device build for fabric deformation.");
                    continue;
                }
                if(Standalone&&CaptureFilter(c,n))continue;
                if(Standalone&&NavigationPart(c,n,path))continue;
                if(c is LODGroup group){
                    if(Standalone)CaptureLevels(group,n,path);
                    continue;
                }
                if(c is UnityEngine.InputSystem.OnScreen.OnScreenControl panelControl&&
                    (type==typeof(UnityEngine.InputSystem.OnScreen.OnScreenStick)||type==typeof(UnityEngine.InputSystem.OnScreen.OnScreenButton))){
                    if(Standalone){
                        data["ui"]=data["canvasApi"]=data["onScreen"]=true;
                        var item=new JObject{
                            {"enabled",panelControl.enabled},{"path",panelControl.controlPath??""}
                        };
                        if(panelControl is UnityEngine.InputSystem.OnScreen.OnScreenStick stick){
                            item["range"]=stick.movementRange;item["origin"]=stick.dynamicOriginRange;
                            item["mode"]=(int)stick.behaviour;item["isolated"]=stick.useIsolatedInputActions;
                            if(!(stick.transform is RectTransform)||!stick.transform.parent||
                               !stick.transform.parent.GetComponentInParent<RectTransform>(true))
                                report.Warn("PS440",path,"Parent the on-screen stick to a Canvas or a RectTransform.");
                            if(stick.useIsolatedInputActions){
                                var serialized=new UnityEditor.SerializedObject(stick);
                                foreach(string field in new[]{"m_PointerDownAction","m_PointerMoveAction"})
                                    if(serialized.FindProperty(field)?.FindPropertyRelative("m_SingletonActionBindings")?.arraySize>0){
                                        report.Warn("PS440",path,"The on-screen stick uses pointer capture. Custom isolated pointer bindings need Play to Lens.");
                                        break;
                                    }
                            }
                        }
                        if((n["onScreen"] as JArray)==null)n["onScreen"]=new JArray();
                        ((JArray)n["onScreen"]).Add(item);
                    }
                    continue;
                }
                if(c is UnityEngine.InputSystem.UI.InputSystemUIInputModule&&n["moduleInput"]!=null)continue;
                if(c is UnityEngine.InputSystem.PlayerInputManager manager){
                    if(Standalone)CaptureManager(manager,n,path);
                    continue;
                }
                if(c is UnityEngine.InputSystem.PlayerInput player){
                    if(Standalone)CapturePlayer(player,n,path);
                    continue;
                }
                if(c is UnityEngine.Video.VideoPlayer playerVideo){CaptureVideo(playerVideo,n,path);continue;}
                if(c is UnityEngine.Playables.PlayableDirector director){
                    if(Standalone)CaptureDirector(n,director,path);
                    continue;
                }
                if(IsSignalReceiver(c)){
                    if(Standalone)CaptureSignals(n,c,path);
                    continue;
                }
                if(CapturePanelInput(c,n,path))continue;
                if(c is UnityEngine.UIElements.UIDocument document){CaptureDocument(n,document,path);continue;}
                if(type==typeof(UnityEngine.EventSystems.EventTrigger))continue; // Listener modes and routing captured by CaptureUI.
                if(c is Behaviour spriteComponent&&(CaptureLibrary(spriteComponent,n,path)||CaptureIK(spriteComponent,n,path)))continue;
                if(c is UnityEngine.Animations.IConstraint constraint&&c is Behaviour){CaptureConstraint(constraint,n,path);continue;}
                if(c is Behaviour rig&&(CaptureVolume(rig,n,path)||CaptureCameraRig(rig,n,path)||CapturePlanarLight(rig,n,path)||CapturePlanarCaster(rig,n,path)))continue;
                if(GraphOutput(type,path))continue;
                if(type.FullName==SpriteDriverType)continue; // Captured with its SpriteRenderer.
                if(Standalone&&c is MonoBehaviour&&(CaptureTrackingSpace(c,n,path)||CaptureAR(c,n,path)))continue;
                if(c is MonoBehaviour&&adapters.Any(adapter=>adapter.Capture(c,n,this,path)))continue;
                if(c is Terrain surface){
                    CaptureTerrain(surface,n,path);
                    continue;
                }
                if(c is Joint2D&&go.GetComponent<Rigidbody>()||c is Rigidbody2D&&go.GetComponent<Rigidbody>())
                    report.Warn("PS117",path,type.Name+" needs a custom adapter or baking.");
                if(c is Graphic graphic&&CustomGeometry(graphic)){
                    var boundary=graphic is MaskableGraphic?typeof(MaskableGraphic):typeof(Graphic);
                    CaptureScript(graphic,boundary,n,path,ScriptCompiler.GraphicOverrides);
                    continue;
                }
                if(c is Selectable selectable&&ManagedSelectable(selectable)){
                    CaptureScript(selectable,typeof(Selectable),n,path);
                    continue;
                }
                // Preserve authored button subclasses (including their own
                // EventSystem overrides). The uGUI layer owns the base state.
                var customButton=c is UnityEngine.UI.Button&&type!=typeof(UnityEngine.UI.Button);
                if(!(c is MonoBehaviour behaviour)||c is PolyVolume||c is PolyScreen||c is PolyImagePass||c is PolyIgnore||
                    c is UnityEngine.EventSystems.UIBehaviour&&!customButton&&(!Standalone||!scripts.Compiles(type)))continue;
                var assembly=ScriptCompiler.ModuleName(type.Assembly);
                if(assembly.StartsWith("Unity.RenderPipelines.",StringComparison.Ordinal)&&!scripts.Compiles(type))continue;
                if(live)
                {
                    // Prefetch serialized animation frames for Play to Lens. Only
                    // include concrete Sprite fields on game scripts, never a
                    // project's entire asset database.
                    foreach(var owner in Owners(type))
                        foreach(var f in owner.GetFields(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance|BindingFlags.DeclaredOnly))
                        {
                            if(f.IsNotSerialized||!f.IsPublic&&!f.IsDefined(typeof(SerializeField),true))continue;
                            if(f.FieldType==typeof(Sprite))assets.SpriteId((Sprite)f.GetValue(behaviour));
                            else if(typeof(IEnumerable<Sprite>).IsAssignableFrom(f.FieldType)&&
                                (f.FieldType==typeof(Sprite[])||f.FieldType==typeof(List<Sprite>))&&
                                f.GetValue(behaviour) is IEnumerable<Sprite> frames)
                                foreach(var frame in frames)assets.SpriteId(frame);
                        }
                    continue;
                }
                if(options.mode==BuildMode.GeometryOnly){report.Warn("PS201",path,"Excluded "+type.FullName+" in geometry-only mode.");continue;}
                CaptureScript(behaviour,customButton?typeof(UnityEngine.UI.Button):typeof(MonoBehaviour),n,path);
            }
            return n;
        }
        int ScriptOrder(MonoBehaviour behaviour)
        {
            var type=behaviour.GetType();
            if(!execution.TryGetValue(type,out int order)){
                var source=MonoScript.FromMonoBehaviour(behaviour);
                order=source?MonoImporter.GetExecutionOrder(source):0;
                if(order==0)order=type.GetCustomAttribute<DefaultExecutionOrder>()?.order??0;
                execution.Add(type,order);
            }
            return order;
        }
        // A component adapter can implement the SDK base class and ask the
        // normal C# compiler to retain fields and overrides from the game.
        // This deliberately excludes private native state owned by the base.
        internal void CaptureScript(MonoBehaviour behaviour,Type boundary,JObject node,string path,params string[] overrides)
        {
            var type=behaviour.GetType();
            if(!Standalone||type==boundary)return;
            if(!boundary.IsAssignableFrom(type))throw new ArgumentException("Invalid component base "+boundary.FullName);
            scripts.Register(type);
            RegisterInputMessages(behaviour);
            scripts.RegisterOverrides(type,boundary,overrides);
            var fields=CaptureFields(behaviour,boundary,path);
            var list=(JArray)node["scripts"]??new JArray();
            var item=new JObject{{"type",TypeKey(type)},{"enabled",behaviour.enabled},{"fields",fields}};
            if(overrides.Length>0)item["extension"]=TypeKey(boundary);
            int order=ScriptOrder(behaviour);
            if(order!=0)item["order"]=order;
            if(Standalone&&HasSceneId(behaviour)&&!string.IsNullOrEmpty(behaviour.gameObject.scene.path))
                sceneScripts.Add((behaviour,behaviour.gameObject.scene,item));
            list.Add(item);
            if(node["scripts"]==null)node["scripts"]=list;
            report.scripts++;
        }
        static void Label(JObject node,string text,Color color,float size,string type)
        {
            node["kind"]=type;node["label"]=new JObject{{"text",text},{"color",V(color)},{"size",size}};
        }
        void PhysicsState(JObject n,GameObject go,string path)
        {
            if(go.TryGetComponent<Rigidbody>(out var b))
            {
                n["body"]=Body3D(b);
                if(Standalone){
                    scenePhysics.Add((b,go.scene,(JObject)n["body"]));
                    CaptureJoints(n,b,path);
                    if(go.TryGetComponent<ConstantForce>(out var push))
                        n["constant3D"]=new JObject{{"enabled",push.enabled},{"force",V(push.force)},
                            {"relativeForce",V(push.relativeForce)},{"torque",V(push.torque)},
                            {"relativeTorque",V(push.relativeTorque)}};
                }
            }
            else if(go.TryGetComponent<Rigidbody2D>(out var b2))
            {
                n["body"]=new JObject{{"mass",b2.mass},{"kinematic",b2.bodyType!=RigidbodyType2D.Dynamic},{"bodyType",(int)b2.bodyType},{"simulated",b2.simulated},{"continuous",b2.collisionDetectionMode==CollisionDetectionMode2D.Continuous},{"gravity",b2.gravityScale},{"drag",b2.linearDamping},{"angularDrag",b2.angularDamping},{"d2",true},{"constraints",(int)b2.constraints}};
                if(Standalone)Dynamics2D(n,b2,path);
            }
            var shapes=new JArray();
            foreach(var c in go.GetComponents<Collider>())
            {
                Vector3 center,size;bool sphere=false;
                if(c is BoxCollider box){center=box.center;size=box.size;}
                else if(c is SphereCollider ball){center=ball.center;size=Vector3.one*ball.radius*2;sphere=true;}
                else if(c is WheelCollider wheel){center=wheel.center;size=Vector3.zero;}
                else if(c is CapsuleCollider cap){center=cap.center;size=Vector3.one*cap.radius*2;size[cap.direction]=cap.height;}
                else if(c is CharacterController motor){center=motor.center;size=new Vector3(motor.radius*2,motor.height,motor.radius*2);}
                else if(c is MeshCollider mc){
                    var bounds=mc.sharedMesh?mc.sharedMesh.bounds:new Bounds();
                    center=bounds.center;size=bounds.size;
                }else if(c is TerrainCollider map){
                    var bounds=map.terrainData?map.terrainData.bounds:new Bounds();
                    center=bounds.center;size=bounds.size;
                }
                else{report.Warn("PS122",path,"Skipped "+c.GetType().Name);continue;}
                var shape=Shape(center,size,sphere,c.isTrigger,c.enabled,c.sharedMaterial?c.sharedMaterial.bounciness:0,false);
                shape["kind"]=c.GetType().Name;
                if(Standalone)scenePhysics.Add((c,go.scene,shape));
                SurfaceSettings(shape,c);
                if(c is WheelCollider tire){
                    if(Standalone)data["wheels"]=true;
                    // Suspension queries supply contacts. There is no solid
                    // wheel shape in the rigidbody's mass or overlap tests.
                    shape["empty"]=true;
                    shape["radius"]=tire.radius;
                    shape["mass"]=tire.mass;
                    shape["wheelDampingRate"]=tire.wheelDampingRate;
                    shape["suspensionDistance"]=tire.suspensionDistance;
                    shape["suspensionSpring"]=JointValue(tire.suspensionSpring);
                    shape["forceAppPointDistance"]=tire.forceAppPointDistance;
                    shape["forwardFriction"]=JointValue(tire.forwardFriction);
                    shape["sidewaysFriction"]=JointValue(tire.sidewaysFriction);
                }
                if(c is MeshCollider surface){
                    if((int)surface.cookingOptions!=30)shape["cookingOptions"]=(int)surface.cookingOptions;
                    if(surface.sharedMesh)MeshSurface(shape,surface,path);
                    else{shape["empty"]=true;shape["convex"]=surface.convex;}
                    capturedColliders.Add((shape,surface,path));
                }
                if(c is TerrainCollider plate)CaptureTerrainCollider(plate,shape,path);
                if(c is CapsuleCollider capsule)shape["capsule"]=capsule.direction;
                if(c is CharacterController controller){
                    data["characters"]=true;
                    shape["capsule"]=1;
                    shape["slopeLimit"]=controller.slopeLimit;
                    shape["stepOffset"]=controller.stepOffset;
                    shape["skinWidth"]=controller.skinWidth;
                    shape["minMoveDistance"]=controller.minMoveDistance;
                    shape["detectCollisions"]=controller.detectCollisions;
                    shape["enableOverlapRecovery"]=controller.enableOverlapRecovery;
                }
                shapes.Add(shape);
            }
            foreach(var c in go.GetComponents<Collider2D>())
            {
                Vector2 size;
                if(c is BoxCollider2D box)size=box.size;
                else if(c is CircleCollider2D circle)size=Vector2.one*circle.radius*2;
                else if(c is CapsuleCollider2D cap)size=cap.size;
                else if(SupportedShape(c))size=Vector2.zero;
                else{report.Warn("PS122",path,"Skipped "+c.GetType().Name);continue;}
                var shape=Shape(c.offset,new Vector3(size.x,size.y,1),c is CircleCollider2D,c.isTrigger,c.enabled,c.sharedMaterial?c.sharedMaterial.bounciness:0,true);
                if(Standalone){
                    meshSources2D.Add((c,shape,path));
                    if(c.errorState!=ColliderErrorState2D.None)shape["errorState"]=(int)c.errorState;
                    if(c.attachedRigidbody&&c.attachedRigidbody.attachedColliderCount>1){
                        if(HasSceneId(c))collisionOrder2D.Add((c,shape));
                        int rank=Attachment2D(c);
                        if(rank>=0)shape["attachment"]=rank;
                    }
                    if(c.usedByEffector)shape["effector"]=true;
                    if(c.sharedMaterial)shape["material2D"]=ContactMaterial(c.sharedMaterial);
                    shape["friction"]=c.friction;
                    shape["bounce"]=c.bounciness;
                    if(c.density!=1)shape["density"]=c.density;
                    if(c.frictionCombine!=PhysicsMaterialCombine2D.Mean)shape["frictionCombine"]=(int)c.frictionCombine;
                    if(c.bounceCombine!=PhysicsMaterialCombine2D.Maximum)shape["bounceCombine"]=(int)c.bounceCombine;
                    if(c.includeLayers.value!=0||c.excludeLayers.value!=0||c.layerOverridePriority!=0){
                        shape["include"]=c.includeLayers.value;shape["exclude"]=c.excludeLayers.value;
                        shape["priority"]=c.layerOverridePriority;
                    }
                    if(c.forceSendLayers.value!=-1)shape["send"]=c.forceSendLayers.value;
                    if(c.forceReceiveLayers.value!=-1)shape["receive"]=c.forceReceiveLayers.value;
                    if(c.contactCaptureLayers.value!=-1)shape["capture"]=c.contactCaptureLayers.value;
                    if(c.callbackLayers.value!=-1)shape["callbacks"]=c.callbackLayers.value;
                }
                shape["kind"]=c is UnityEngine.Tilemaps.TilemapCollider2D?"Tilemaps.TilemapCollider2D":c.GetType().Name;
                if(Standalone&&c.compositeCapable){
                    shape["compositeOperation"]=(int)c.compositeOperation;
                    shape["compositeOrder"]=c.compositeOrder;
                    var target=c.composite?c.composite:c.attachedRigidbody?c.attachedRigidbody.GetComponent<CompositeCollider2D>():null;
                    if(target)shape["compositeId"]=Id(target.transform);
                }
                if(c.compositeOperation!=Collider2D.CompositeOperation.None&&c.composite)shape["merged"]=true;
                bool tiled=c is BoxCollider2D tiledBox&&tiledBox.autoTiling||
                    c is PolygonCollider2D tiledPolygon&&tiledPolygon.autoTiling;
                if(tiled)shape["autoTiling"]=true;
                if(tiled&&c is PolygonCollider2D)data["polygonEdits"]=true;
                if(tiled||c is CustomCollider2D||c is PolygonCollider2D||c is EdgeCollider2D||c is CompositeCollider2D||c is UnityEngine.Tilemaps.TilemapCollider2D)
                    CapturePaths(shape,c,path);
                if(c is BoxCollider2D rounded&&rounded.edgeRadius>0){
                    shape["edge"]=rounded.edgeRadius;
                    data["polygons"]=true;
                }
                if(c is CapsuleCollider2D capsule)shape["capsule"]=capsule.direction==CapsuleDirection2D.Horizontal?0:1;
                shapes.Add(shape);
            }
            if(shapes.Count>0)n["shapes"]=shapes;
        }
        static JObject Shape(Vector3 center,Vector3 size,bool sphere,bool trigger,bool enabled,float bounce,bool d2)=>
            new JObject{{"center",V(center)},{"size",V(size)},{"sphere",sphere},{"trigger",trigger},{"enabled",enabled},{"bounce",bounce},{"d2",d2}};
        // A profile may be inline or backed by an asset shared by several
        // components. Capture it with the ordinary serializer and read it
        // through its actual player getters, including inherited generics.
        internal JObject ManagedSettings(object instance,Type valueType,string path,params string[] properties)
        {
            if(instance==null)return null;
            var cls=instance.GetType();
            return new JObject{
                {"value",Value(instance,path,0)},
                {"read",scripts.ManagedGetter(cls,"Value")},
                {"fields",new JObject(properties.Select(name=>new JProperty(name,scripts.ManagedGetter(valueType,name))))}
            };
        }

        internal JToken Reference(Object o,string path)
        {
            if(!o)return JValue.CreateNull();
            if(Standalone)scripts.AssetType(o.GetType());
            if(Standalone&&o is ScriptableObject imageLibrary&&o.GetType().FullName=="UnityEngine.XR.ARSubsystems.XRReferenceImageLibrary")
                return ImageLibrary(imageLibrary,path);
            if(o is SceneAsset sceneAsset)return new JObject{{"$type","UnityEditor.SceneAsset"},{"name",sceneAsset.name},{"path",AssetDatabase.GetAssetPath(sceneAsset)}};
#if UNITY_6000_7_OR_NEWER
            if(Standalone&&o is UnityEngine.UIElements.UIAnimationClip uiClip)return UIClipReference(uiClip,path);
#endif
            if(Standalone&&o is UnityEngine.VFX.VisualEffectAsset graph)return GraphReference(graph,path);
            if(o is AnimationClip clip)return PlayableClipReference(clip);
            if(Standalone&&o is UnityEngine.AI.NavMeshData nav)return NavAsset(nav);
            if(Standalone&&o is AvatarMask mask)return AvatarReference(mask);
            if(Standalone&&o is Avatar avatar)return AvatarReference(avatar);
            if(Standalone&&o is RuntimeAnimatorController controller)return ControllerReference(controller,path);
            if(o is UnityEngine.Audio.AudioMixerSnapshot state&&Standalone)return SnapshotReference(state,path);
            if(o is UnityEngine.Audio.AudioMixer mixer&&Standalone)return Mixer(mixer,path);
            if(o is UnityEngine.Audio.AudioMixerGroup group&&Standalone)return MixerGroup(group,path);
            if(Standalone&&o is UnityEngine.Video.VideoClip film)return MovieToken(film,path);
            if(o is AudioClip sound)return live?JValue.CreateNull():ClipToken(sound);
            if(Standalone&&o is TextAsset file)return IncludeFile(file);
            if(Standalone&&o is Font font)return new JObject{{"$font",Face(font)}};
            if(Standalone&&o is UnityEngine.U2D.SpriteAtlas atlas)return Sheet(atlas);
            if(o is Sprite sprite)return new JObject{{"$sprite",assets.SpriteId(sprite)}};
            if(Standalone&&o is Cubemap cm)return new JObject{{"$texture",assets.TextureId(cm)}};
            if(o is RenderTexture rt)return new JObject{{"$texture",assets.TextureId(rt)}};
            if(Standalone&&o is ComputeShader compute)return ComputeReference(compute);
            if(Standalone&&(o is Texture3D||o is Texture2DArray))return VolumeReference((Texture)o);
            if(o is Texture2D texture)return new JObject{{"$texture",assets.TextureId(texture)}};
            if(o is PhysicsMaterial contact)return ContactMaterial(contact);
            if(o is PhysicsMaterial2D physicsMaterial)return ContactMaterial(physicsMaterial);
            if(Standalone&&o is TerrainData terrain)return new JObject{{"$terrainData",TerrainId(terrain,path)}};
            if(Standalone&&o is TerrainLayer layer)return new JObject{{"$terrainLayer",TerrainLayerId(layer)}};
            if(Standalone&&o is Mesh mesh)return new JObject{{"$mesh",EditableId(mesh,path)}};
            if(o is Shader shader&&Standalone){
                if(inFeature==0)CaptureShaderReference(shader,path);
                return new JObject{{"$shader",shader.name}};
            }
            if(o is Material mat){
                if(Standalone&&inFeature==0)CaptureMaterialReference(mat,path);
                var surface=assets.Surface(mat,path);
                if(inFeature>0)CheckBlit(mat,surface,path);
                else if(Standalone&&mat)standalonePasses[mat]=(surface,path);
                return new JObject{{"$material",surface}};
            }
            if(o is ScriptableObject asset&&Standalone)return ScriptableReference(asset,path);
            var go=o is Component c?c.gameObject:o as GameObject;
            if(!go)throw new NotSupportedException("Cannot serialize asset "+o.GetType().FullName+".");
            if(Id(go.transform)==0&&EditorUtility.IsPersistent(go))
            {
                var root=go.transform.root;
                templates.Add(root);Visit(root);
            }
            if(Id(go.transform)==0)throw new NotSupportedException("Reference leaves the exported hierarchy: "+go.name);
            var token=new JObject{{"$id",Id(go.transform)},{"kind",TypeKey(o.GetType())}};
            if(o is MonoBehaviour){
                var same=go.GetComponents(o.GetType()).Where(item=>item&&item.GetType()==o.GetType()).ToArray();
                if(same.Length>1)token["$ordinal"]=Array.IndexOf(same,o);
            }
            if(o is UnityEngine.Video.VideoPlayer player)
                token["$player"]=Array.IndexOf(go.GetComponents<UnityEngine.Video.VideoPlayer>(),player);
            if(FilterFields.ContainsKey(o.GetType()))token["$filter"]=Array.IndexOf(go.GetComponents<Component>().Where(c=>c&&FilterFields.ContainsKey(c.GetType())).ToArray(),o);
            if(o is AudioSource speaker)token["$source"]=Array.IndexOf(go.GetComponents<AudioSource>(),speaker);
            if(o.GetType()==typeof(UnityEngine.EventSystems.EventTrigger))
                token["$trigger"]=Array.IndexOf(go.GetComponents(o.GetType()),o);
            if(o.GetType().FullName=="PolySpecs.XR.SpecsGesture")
                token["$gesture"]=Array.IndexOf(go.GetComponents(o.GetType()),o);
            if(o is Joint joint3D)
                token["$joint3D"]=Array.IndexOf(go.GetComponents<Joint>(),joint3D);
            if(o is Joint2D joint)
                token["$joint"]=Array.IndexOf(go.GetComponents<Joint2D>(),joint);
            if(o is Collider||o is Collider2D)
            {
                var colliders=go.GetComponents<Collider>().Where(c=>c is BoxCollider||c is SphereCollider||
                        c is CapsuleCollider||c is WheelCollider||c is CharacterController||c is MeshCollider||c is TerrainCollider).Cast<Object>()
                    .Concat(go.GetComponents<Collider2D>().Where(SupportedShape)).ToList();
                int index=colliders.IndexOf(o);
                if(index<0)throw new NotSupportedException("Unsupported collider reference "+o.name);
                token["$shape"]=index;
            }
            return token;
        }
#if UNITY_6000_7_OR_NEWER
        JObject TableMetadata(Object owner,IReadOnlyList<Unity.Localization.MetadataCollection> values)
        {
            using var serialized=new SerializedObject(owner);
            var graph=new ManagedGraph(serialized);
            var rows=new JArray();
            for(int i=0;i<values.Count;i++){
                var references=values[i]?.Entries;
                string path=owner.name+".metadata["+i+"]";
                rows.Add(references==null?new JArray():
                    Value(references.ToArray(),path,0,owner,"",graph,true));
            }
            var fields=new JObject{{"slots",rows}};
            WriteReferences(graph,fields,owner);
            return fields;
        }
#endif
        JToken Value(object value,string path,int depth,Object serializedOwner=null,string property=null,
            ManagedGraph graph=null,bool byReference=false)
        {
            if(value==null)return graph?.NullField(property)??JValue.CreateNull();
#if UNITY_6000_7_OR_NEWER
            if(Standalone&&(!byReference||graph==null)){
                if(value is Unity.Localization.ResourceAssetEntry resource)scripts.LocaleStore(resource.Default);
                if(value is Unity.Localization.LocalizedReference ar&&ScriptCompiler.AssetReference(ar.GetType()))return scripts.LocalizedAssetValue(ar);
                if(value is Unity.Localization.LocalizedString textRef)return scripts.LocalizedValue(textRef,v=>Value(v,path,depth+1));
            }
            if(Standalone&&value is UnityEngine.UIElements.VisualElementReference elementRef){
                Toolkit()["authoring"]=true;
                var t=elementRef.GetType();
                var entry=new JObject{{"$type",TypeKey(t)},{"panelRenderer",Reference(elementRef.panelRenderer,path)},
                    {"authoringPath",AuthorPath(elementRef.authoringPath)}};
                if(t.IsGenericType)entry["elementType"]=TypeKey(t.GetGenericArguments()[0]);
                return entry;
            }
            if(Standalone&&value is UnityEngine.UIElements.AuthoringIdPath idPath)return AuthorPath(idPath);
#endif
            // A generic collection can close over UnityEngine.Object.
            // Unity keeps those references in the object table even when
            // SerializeReference is present on the field. Only managed
            // class instances have host-local reference identities.
            if(byReference&&graph!=null&&!(value is Object)){
                if(value is IList references){
                    var pointerList=new JArray();
                    for(int i=0;i<references.Count;i++){
                        object entry=references[i];
                        if(entry==null)pointerList.Add(JValue.CreateNull());
                        else if(entry is Object)pointerList.Add(Value(entry,path+"["+i+"]",depth+1,
                            serializedOwner,property+".Array.data["+i+"]",graph));
                        else pointerList.Add(graph.Reference(entry,property+".Array.data["+i+"]",path+"["+i+"]"));
                    }
                    return pointerList;
                }
                return graph.Reference(value,property,path);
            }
            if(depth>8)throw new NotSupportedException("Nested field depth exceeds 8.");
            if(Standalone&&IsAddressReference(value.GetType()))return AddressReference(value);
            // An AsyncOperationHandle belongs to the process that started
            // its operation. Initialize fields and array elements as invalid.
            if(Standalone&&value.GetType().Namespace=="UnityEngine.ResourceManagement.AsyncOperations"&&
               (value.GetType().Name=="AsyncOperationHandle"||value.GetType().Name=="AsyncOperationHandle`1")){
                if(data["addresses"]==null)data["addresses"]=new JArray();
                return new JObject{{"$runtimeDefault",TypeKey(value.GetType())}};
            }
            if(IsReader(value.GetType()))return Reader(value,path);
            if(value is UnityEngine.InputSystem.InputAction||value is UnityEngine.InputSystem.InputActionProperty||
               value is UnityEngine.InputSystem.InputActionReference||value is UnityEngine.InputSystem.InputActionAsset||
               value is UnityEngine.InputSystem.InputActionMap)return inputs.Reference(value,path);
            if(value is Object obj)return Reference(obj,path);
            if(value is UnityEngine.Events.UnityEventBase signal)
            {
                if(graph!=null&&signal.GetPersistentEventCount()>0)property=graph.Property(property);
                return new JObject{{"$event",Callbacks(path,signal,serializedOwner,property)},{"$type",TypeKey(signal.GetType())}};
            }
            if(value is AnimationCurve curve){data["curves"]=true;return CurveData.Curve(curve);}
            if(value is Gradient gradient){data["curves"]=true;return CurveData.Ramp(gradient);}
            if(value is PropertyName propertyName)return PropertyId(propertyName);
            if(value.GetType().IsGenericType&&value.GetType().GetGenericTypeDefinition()==typeof(ExposedReference<>))
                return CaptureExposed(value,path);
            if(value.GetType().Namespace=="UnityEngine.AI"&&NavStruct(value,path,depth) is JToken navStruct)return navStruct;
            // Navigation registrations and cached ray hits belong to the
            // editor's world. Reinitialize them in the standalone scene.
            if(value is UnityEngine.AI.NavMeshDataInstance||value is UnityEngine.AI.NavMeshLinkInstance||
                value is UnityEngine.AI.OffMeshLinkData||value is UnityEngine.AI.NavMeshHit||value is UnityEngine.AI.NavMeshTriangulation){
                scripts.RequireNavMesh();
                return new JObject{{"$runtimeDefault",TypeKey(value.GetType())}};
            }
            if(value.GetType().Namespace=="UnityEngine"&&ScriptCompiler.ContactRecord(value.GetType().Name))
                return new JObject{{"$runtimeDefault",TypeKey(value.GetType())}};
            if(value.GetType().Namespace=="UnityEngine.LowLevelPhysics"&&!value.GetType().IsEnum)
                return new JObject{{"$runtimeDefault",TypeKey(value.GetType())}};
            if(value is RaycastHit||value is RaycastHit2D||value is WheelHit||value is FrameTiming||
               value.GetType().Namespace=="UnityEngine"&&ScriptCompiler.PhysicsCommand(value.GetType().Name))
                return new JObject{{"$runtimeDefault",TypeKey(value.GetType())}};
            // Native handles are process-local. Recreate them in Awake or Start.
            if(ScriptCompiler.IsGraphValue(value.GetType()))
                return new JObject{{"$type",TypeKey(value.GetType())}};
            if(value is BoundingSphere sphere)
                return new JObject{{"$type","BoundingSphere"},{"$struct",true},
                    {"position",new JObject{{"$v",V(sphere.position)}}},{"radius",sphere.radius}};
            if(value is LOD lod){
                var lodRenderers=new JArray();
                foreach(var renderer in lod.renderers??System.Array.Empty<Renderer>())
                    lodRenderers.Add(Value(renderer,path,depth+1));
                return new JObject{{"$type","LOD"},{"$struct",true},{"screenRelativeTransitionHeight",lod.screenRelativeTransitionHeight},
                    {"fadeTransitionWidth",lod.fadeTransitionWidth},{"renderers",lodRenderers}};
            }
            if(value is LayerMask mask)return mask.value;
#if UNITY_6000_7_OR_NEWER
            if(value is RenderingLayerMask renderingMask)return renderingMask.value;
#endif
            if(value is ContactFilter2D filter){
                data["queries2D"]=true;
                return new JObject{{"$type","ContactFilter2D"},{"$struct",true},
                    {"useTriggers",filter.useTriggers},{"useLayerMask",filter.useLayerMask},{"layerMask",filter.layerMask.value},
                    {"useDepth",filter.useDepth},{"useOutsideDepth",filter.useOutsideDepth},
                    {"minDepth",float.IsFinite(filter.minDepth)?filter.minDepth:float.MinValue},
                    {"maxDepth",float.IsFinite(filter.maxDepth)?filter.maxDepth:float.MaxValue},
                    {"useNormalAngle",filter.useNormalAngle},{"useOutsideNormalAngle",filter.useOutsideNormalAngle},
                    {"minNormalAngle",filter.minNormalAngle},{"maxNormalAngle",filter.maxNormalAngle}};
            }
            // Bound engine records use their public representation.
            // Compiled player types need the serialized backing fields the
            // generated IL actually reads, including nested option lists.
            if((!Standalone||!scripts.Compiles(value.GetType()))&&ChoiceValue(value,path,depth) is JObject choiceValue)return choiceValue;
            if(JointValue(value) is JObject jointValue)return jointValue;
            if(value is ParticleSystem.Burst||value is ParticleSystem.Particle||value is ParticleSystem.MinMaxCurve||value is ParticleSystem.MinMaxGradient)
                return ParticleValue(value);
            JToken Struct(params object[] fields)
            {
                data["values"]=true;
                return new JObject{{"$value",TypeKey(value.GetType())},{"data",new JArray(fields)}};
            }
            var numeric=value.GetType();
            if(ScriptCompiler.NumericData(numeric))return NumericValue(value,path,depth);
            if(ScriptCompiler.InlineStorage(numeric))return InlineValue(value,path,depth);
            if(value is Vector2Int iv2)return new JObject{{"$v",new JArray(iv2.x,iv2.y)}};
            if(value is Vector3Int iv3)return new JObject{{"$v",new JArray(iv3.x,iv3.y,iv3.z)}};
            if(value is Vector4 v4)return new JObject{{"$v",new JArray(v4.x,v4.y,v4.z,v4.w)}};
            if(value is Rect rect)return Struct(rect.x,rect.y,rect.width,rect.height);
            if(value is RectInt ri)return Struct(ri.x,ri.y,ri.width,ri.height);
            if(value is Bounds bounds)return Struct(bounds.center.x,bounds.center.y,bounds.center.z,bounds.size.x,bounds.size.y,bounds.size.z);
            if(value is BoundsInt bi)return Struct(bi.position.x,bi.position.y,bi.position.z,bi.size.x,bi.size.y,bi.size.z);
            if(value is Plane plane)return Struct(plane.normal.x,plane.normal.y,plane.normal.z,plane.distance);
            if(value is UnityEngine.Rendering.SphericalHarmonicsL2 sh){
                data["harmonics"]=true;
                return Struct(Harmonics(sh));
            }
            if(value is Matrix4x4 matrix)return Struct(Enumerable.Range(0,16).Select(i=>(object)matrix[i]).ToArray());
            if(value is Vector3 v)return new JObject{{"$v",V(v)}};
            if(value is Vector2 v2)return new JObject{{"$v",V(v2)}};
            if(value is Quaternion q)return new JObject{{"$v",V(q)}};
            if(value is Color32 rgba)return new JObject{{"$c",new JArray(rgba.r,rgba.g,rgba.b,rgba.a)}};
            if(value is Color color)return new JObject{{"$c",V(color)}};
            if(value is string s){if(Standalone)scripts.RecordTypeName(s);return s;}
            if(value is bool b)return b?1:0;
            if(value is UnityEngine.TextCore.LowLevel.FontFeatureLookupFlags flags && !ValidPairFlags(flags)){
                if(!warnedFeatureFlags){
                    warnedFeatureFlags=true;
                    report.Warn("PS327",path,"The font contains undefined glyph pair bits. Only the saved spacing and ligature flags are retained. Verify character spacing in Preview.");
                }
                return (int)DefinedPairFlags(flags);
            }
            if(value.GetType().IsEnum){
                var underlying=Enum.GetUnderlyingType(value.GetType());
                value=Convert.ChangeType(value,underlying,System.Globalization.CultureInfo.InvariantCulture);
            }
            if(value is long||value is ulong){
                var bits=value is long signed?unchecked((ulong)signed):(ulong)value;
                data["i64"]=true;
                return new JObject{{"$i64",new JArray(unchecked((uint)bits),unchecked((int)(bits>>32)))}};
            }
            // IL consumes Char as an unsigned UTF-16 code unit.
            if(value is char unit)return new JValue((int)unit);
            if(value.GetType().IsPrimitive)return new JValue(value);
            if(CollectionKind(value.GetType()) is string kind)
            {
                data["collections"]=true;
                var items=new JArray();
                var entries=new JObject{{"$collection",kind},{"items",items}};
                if(value is IDictionary dictionary){
                    if(Standalone)entries["keyType"]=scripts.SerializedKey(value.GetType().GetGenericArguments()[0]);
                    foreach(DictionaryEntry item in dictionary){
                        var pair=property+".Array.data["+items.Count+"]";
                        items.Add(new JArray(
                            Value(item.Key,path+".key",depth+1,serializedOwner,pair+".first",graph),
                            Value(item.Value,path+".value",depth+1,serializedOwner,pair+".second",graph)));
                    }
                }
                else foreach(var item in (IEnumerable)value)items.Add(Value(item,path+"[]",depth+1));
                return entries;
            }
            if(value is Array rectangle&&rectangle.Rank>1){
                if(rectangle.Rank>8||rectangle.Length>1000000)
                    throw new NotSupportedException("Rectangular array exceeds eight dimensions or one million elements.");
                var dimensions=new JArray();
                for(int dim=0;dim<rectangle.Rank;dim++){
                    if(rectangle.GetLowerBound(dim)!=0)throw new NotSupportedException("Only zero-based arrays are supported.");
                    dimensions.Add(rectangle.GetLength(dim));
                }
                var items=new JArray();
                foreach(var cell in rectangle)items.Add(Value(cell,path+"[]",depth+1));
                var element=rectangle.GetType().GetElementType();
                var elementKind=element.IsEnum?Enum.GetUnderlyingType(element):element;
                data["rectArrays"]=true;
                return new JObject{{"$dimensions",dimensions},{"items",items},
                    {"numeric",elementKind==typeof(int)?1:elementKind==typeof(uint)?2:0},
                    {"element",element.IsValueType&&!element.IsEnum&&!element.IsPrimitive?TypeKey(element):""},
                    {"primitive",element.IsPrimitive||element.IsEnum}};
            }
            if(value is IList list)
            {
                var a=new JArray();
                for(int i=0;i<list.Count;i++)
                    a.Add(Value(list[i],path+"["+i+"]",depth+1,serializedOwner,property+".Array.data["+i+"]",graph));
                return a;
            }
            if(value.GetType().IsSerializable)
            {
                foreach(var view in views)if(view.CaptureSettings(value,this,path) is JToken effect)return effect;
                var fields=new JObject();
                if(scripts.Serialized(value.GetType())){
                    fields["$type"]=TypeKey(value.GetType());
                    if(value.GetType().IsValueType)fields["$struct"]=true;
                }
                foreach(var field in SerializedInstanceFields(value.GetType()))
                {
                    if(fields.ContainsKey(field.Name)){
                        report.Error("PS203",path+"."+field.Name,"Duplicate field on a base type.");
                        continue;
                    }
                    fields[field.Name]=Value(field.GetValue(value),path+"."+field.Name,depth+1,serializedOwner,property+"."+field.Name,graph,
                        field.IsDefined(typeof(SerializeReference),false));
                }
                return fields;
            }
            throw new NotSupportedException("Unsupported field type "+value.GetType());
        }
    }
}
