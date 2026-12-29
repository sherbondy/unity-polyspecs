using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.AI;
using UnityEngine.SceneManagement;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesNavQueries { get; private set; }
        internal void RequireNavQueries()
        {
            RequireNavMesh();
            UsesNavQueries=QueriesNavigation=UsesBuffers=UsesJobs=UsesValues=true;
        }
        internal bool UsesNavMesh { get; private set; }
        internal bool BuildsNavMesh { get; private set; }
        internal bool CollectsNavMesh { get; private set; }
        internal bool QueriesNavigation { get; private set; }
        internal void RequireNavMesh()=>UsesNavMesh=true;
        internal void NavMeshMethod(string type,string name)
        {
            RequireNavMesh();
            if(type=="AI.NavMeshAgent"||type=="AI.NavMesh"&&
                (name=="CalculatePath"||name=="SamplePosition"||name=="Raycast"||
                 name=="FindClosestEdge"||name=="CalculateTriangulation"))QueriesNavigation=true;
            if(type=="AI.NavMeshBuilder"||type.EndsWith(".NavMeshSurface",StringComparison.Ordinal)&&
                (name=="BuildNavMesh"||name=="UpdateNavMesh")){
                if(name!="CollectSources"&&name!="Cancel")BuildsNavMesh=true;
                else CollectsNavMesh=true;
                UsesValues=true;
                UsesMeshes=true;
                if(name=="CollectSources"||name=="BuildNavMesh"||name=="UpdateNavMesh")
                    ReadsFilters=true;
            }
            if(type=="AI.NavMeshBuildSource")UsesValues=true;
        }
    }

    // Only the built-in AI module is required. Capture the package components
    // separately so a project without com.unity.ai.navigation can still build.
    internal sealed partial class SceneCompiler
    {
        const int MaxNavTriangles=131072;
        readonly List<NavMeshData> navAssets=new List<NavMeshData>();
        readonly Dictionary<NavMeshData,int> navAgentIds=new Dictionary<NavMeshData,int>();
        int navTriangleCount;
        bool hasNavSurfaces,hasNavAgents;
        readonly List<string> unbakedSurfaces=new List<string>();

        static T NavProperty<T>(Component c,string key,T fallback)
        {
            var p=c.GetType().GetProperty(key,BindingFlags.Public|BindingFlags.Instance);
            return p?.CanRead==true&&p.GetValue(c) is T result?result:fallback;
        }

        internal JToken NavAsset(NavMeshData asset)
        {
            scripts.RequireNavMesh();
            if(!asset)return JValue.CreateNull();
            int index=navAssets.IndexOf(asset);
            if(index<0){index=navAssets.Count;navAssets.Add(asset);}
            return new JObject{{"$navAsset",index}};
        }

        bool NavigationPart(Component c,JObject node,string path)
        {
            if(!(c is Behaviour part))return false;
            var kind=TypeKey(c.GetType());
            if(c is NavMeshAgent agent){
                hasNavAgents=true;
                var costs=new JArray();
                // Unity's edit-time component returns zero for every area.
                // Agents inherit project costs when they enter the NavMesh.
                if(Application.isPlaying&&agent.isOnNavMesh)
                    for(int i=0;i<32;i++)costs.Add(agent.GetAreaCost(i));
                node["navAgent"]=new JObject{
                    {"enabled",agent.enabled},{"agentTypeID",agent.agentTypeID},{"areaMask",agent.areaMask},
                    {"height",agent.height},{"radius",agent.radius},{"baseOffset",agent.baseOffset},
                    {"speed",agent.speed},{"acceleration",agent.acceleration},{"angularSpeed",agent.angularSpeed},
                    {"stoppingDistance",agent.stoppingDistance},{"autoBraking",agent.autoBraking},
                    {"autoTraverseOffMeshLink",agent.autoTraverseOffMeshLink},{"autoRepath",agent.autoRepath},
                    {"avoidancePriority",agent.avoidancePriority},{"obstacleAvoidanceType",(int)agent.obstacleAvoidanceType},
                    {"updateRotation",agent.updateRotation},{"updatePosition",agent.updatePosition},
                    {"updateUpAxis",agent.updateUpAxis},{"costs",costs}
                };
            }
            else if(c is NavMeshObstacle obstacle){
                node["navObstacle"]=new JObject{
                    {"enabled",obstacle.enabled},{"shape",(int)obstacle.shape},{"center",V(obstacle.center)},
                    {"size",V(obstacle.size)},{"radius",obstacle.radius},{"height",obstacle.height},
                    {"velocity",V(obstacle.velocity)},{"carving",obstacle.carving},
                    {"carveOnlyStationary",obstacle.carveOnlyStationary},{"carvingMoveThreshold",obstacle.carvingMoveThreshold},
                    {"carvingTimeToStationary",obstacle.carvingTimeToStationary}
                };
            }
            else if(kind=="Unity.AI.Navigation.NavMeshSurface"||kind=="AI.NavMeshSurface"){
                hasNavSurfaces=true;
                var asset=NavProperty<NavMeshData>(c,"navMeshData",null);
                var type=NavProperty(c,"agentTypeID",0);
                if(asset)navAgentIds[asset]=type;
                else unbakedSurfaces.Add(path);
                var surface=new JObject{{"kind",kind},{"enabled",part.enabled},{"agentTypeID",type},{"navMeshData",NavAsset(asset)},
                    {"size",V(NavProperty(c,"size",Vector3.zero))},{"center",V(NavProperty(c,"center",Vector3.zero))},
                    {"layerMask",NavProperty<LayerMask>(c,"layerMask",-1).value},
                    {"useGeometry",(int)NavProperty(c,"useGeometry",NavMeshCollectGeometry.RenderMeshes)},
                    {"defaultArea",NavProperty(c,"defaultArea",0)},{"minRegionArea",NavProperty(c,"minRegionArea",2f)},
                    {"ignoreNavMeshAgent",NavProperty(c,"ignoreNavMeshAgent",true)},{"ignoreNavMeshObstacle",NavProperty(c,"ignoreNavMeshObstacle",true)}};
                foreach(var field in new[]{"overrideTileSize","overrideVoxelSize","buildHeightMesh"})surface[field]=NavProperty(c,field,false);
                var collect=c.GetType().GetProperty("collectObjects")?.GetValue(c);
                if(collect!=null)surface["collectObjects"]=Convert.ToInt32(collect);
                surface["tileSize"]=NavProperty(c,"tileSize",256);
                surface["voxelSize"]=NavProperty(c,"voxelSize",.16666667f);
                AddNavigationPart(node,"navSurface",surface);
            }
            else if(kind=="Unity.AI.Navigation.NavMeshLink"||kind=="AI.NavMeshLink"||kind=="AI.OffMeshLink"){
                var a=NavProperty<Transform>(c,"startTransform",null);
                var b=NavProperty<Transform>(c,"endTransform",null);
                var entry=new JObject{
                    {"kind",kind},{"enabled",part.enabled},{"agentTypeID",NavProperty(c,"agentTypeID",0)},
                    {"area",NavProperty(c,"area",0)},{"width",NavProperty(c,"width",0f)},
                    {"startPoint",V(NavProperty(c,"startPoint",Vector3.zero))},{"endPoint",V(NavProperty(c,"endPoint",Vector3.zero))},
                    {"bidirectional",NavProperty(c,"bidirectional",NavProperty(c,"biDirectional",true))},
                    {"autoUpdate",NavProperty(c,"autoUpdate",NavProperty(c,"autoUpdatePositions",false))},
                    {"activated",NavProperty(c,"activated",true)},{"costModifier",NavProperty(c,"costModifier",NavProperty(c,"costModifier",-1))}
                };
                if(a)entry["startTransform"]=Reference(a,path);
                if(b)entry["endTransform"]=Reference(b,path);
                if(node["navLinks"]==null)node["navLinks"]=new JArray();
                ((JArray)node["navLinks"]).Add(entry);
            }
            else if(kind=="Unity.AI.Navigation.NavMeshModifier"||kind=="Unity.AI.Navigation.NavMeshModifierVolume"||
                kind=="AI.NavMeshModifier"||kind=="AI.NavMeshModifierVolume"){
                var test=c.GetType().GetMethod("AffectsAgentType",new[]{typeof(int)});
                var agents=new JArray();
                for(int i=0;i<NavMesh.GetSettingsCount();i++){
                    int id=NavMesh.GetSettingsByIndex(i).agentTypeID;
                    if(test==null||test.Invoke(c,new object[]{id}) is true)agents.Add(id);
                }
                AddNavigationPart(node,"navModifier",new JObject{
                    {"kind",kind},{"enabled",part.enabled},{"agents",agents},{"area",NavProperty(c,"area",0)},
                    {"volume",kind.EndsWith("Volume",StringComparison.Ordinal)},
                    {"center",V(NavProperty(c,"center",Vector3.zero))},{"size",V(NavProperty(c,"size",Vector3.one))},
                    {"ignoreFromBuild",NavProperty(c,"ignoreFromBuild",false)},{"overrideIgnore",true},
                    {"overrideArea",NavProperty(c,"overrideArea",false)},{"applyToChildren",NavProperty(c,"applyToChildren",true)},
                    {"overrideGenerateLinks",NavProperty(c,"overrideGenerateLinks",false)},{"generateLinks",NavProperty(c,"generateLinks",false)}});
            }
            else return false;
            scripts.RequireNavMesh();
            return true;
        }

        static JObject NavDebug(NavMeshBuildDebugSettings debug)=>new JObject{
            {"$type","AI.NavMeshBuildDebugSettings"},{"$struct",true},{"flags",(int)debug.flags}
        };

        static JObject NavSettings(NavMeshBuildSettings s)=>new JObject{
            {"name",NavMesh.GetSettingsNameFromID(s.agentTypeID)},{"agentTypeID",s.agentTypeID},{"agentHeight",s.agentHeight},
            {"agentClimb",s.agentClimb},{"agentRadius",s.agentRadius},{"agentSlope",s.agentSlope},
            {"minRegionArea",s.minRegionArea},{"overrideVoxelSize",s.overrideVoxelSize},{"voxelSize",s.voxelSize},
            {"overrideTileSize",s.overrideTileSize},{"tileSize",s.tileSize},{"buildHeightMesh",s.buildHeightMesh},
            {"maxJumpAcrossDistance",s.maxJumpAcrossDistance},{"ledgeDropHeight",s.ledgeDropHeight},
            {"maxJobWorkers",s.maxJobWorkers},{"preserveTilesOutsideBounds",s.preserveTilesOutsideBounds},
            {"debug",NavDebug(s.debug)}
        };

        JToken NavStruct(object value,string path,int depth)
        {
            var type=TypeKey(value.GetType());
            JObject obj;
            if(value is NavMeshBuildSettings settings){
                obj=NavSettings(settings);obj.Remove("name");
            }else if(value is NavMeshBuildDebugSettings debug){
                obj=NavDebug(debug);
            }else if(value is NavMeshLinkData link){
                obj=new JObject{{"startPosition",Value(link.startPosition,path,depth+1)},{"endPosition",Value(link.endPosition,path,depth+1)},
                    {"costModifier",link.costModifier},{"width",link.width},{"bidirectional",link.bidirectional},
                    {"area",link.area},{"agentTypeID",link.agentTypeID}};
            }else if(value is NavMeshQueryFilter filter){
                var costs=new JArray();
                for(int i=0;i<32;i++)costs.Add(filter.GetAreaCost(i));
                obj=new JObject{{"agentTypeID",filter.agentTypeID},{"areaMask",filter.areaMask},{"costs",costs}};
            }else if(value is NavMeshBuildSource entry){
                obj=new JObject{{"transform",Value(entry.transform,path,depth+1)},{"size",Value(entry.size,path,depth+1)},
                    {"component",Reference(entry.component,path)},{"sourceObject",Reference(entry.sourceObject,path)},
                    {"area",entry.area},{"shape",(int)entry.shape},{"generateLinks",entry.generateLinks}};
            }else if(value is NavMeshBuildMarkup mark){
                obj=new JObject{{"root",Reference(mark.root,path)},{"overrideArea",mark.overrideArea},{"area",mark.area},
                    {"overrideIgnore",mark.overrideIgnore},{"ignoreFromBuild",mark.ignoreFromBuild},{"applyToChildren",mark.applyToChildren},
                    {"generateLinks",mark.generateLinks},{"overrideGenerateLinks",mark.overrideGenerateLinks}};
            }else return null;
            scripts.RequireNavMesh();
            obj["$type"]=type;obj["$struct"]=true;
            return obj;
        }

        // CalculateTriangulation is global. Never disable a user's surface or
        // remove their data. Temporarily place a second instance above every
        // loaded tile and read back only that instance in its own basis.
        JObject NavGeometry(NavMeshTriangulation t,Vector3 offset,float threshold,int agent)
        {
            var vertices=new JArray();
            var corners=new JArray();
            var areas=new JArray();
            var indices=new Dictionary<int,int>();
            int Rebase(int input)
            {
                if(indices.TryGetValue(input,out int index))return index;
                index=indices.Count;
                indices.Add(input,index);
                var p=t.vertices[input]-offset;
                vertices.Add(p.x);vertices.Add(p.y);vertices.Add(p.z);
                return index;
            }
            for(int i=0;i<t.indices.Length;i+=3){
                if(t.vertices[t.indices[i]].y<threshold)continue;
                if(++navTriangleCount>MaxNavTriangles)
                    throw new NotSupportedException("Navigation geometry exceeds 131,072 triangles. Reduce the bake bounds or increase the voxel size.");
                corners.Add(Rebase(t.indices[i]));corners.Add(Rebase(t.indices[i+1]));corners.Add(Rebase(t.indices[i+2]));
                areas.Add(t.areas[i/3]);
            }
            return new JObject{{"agentTypeID",agent},{"vertices",vertices},{"indices",corners},{"areas",areas}};
        }

        // A GameObject can carry one surface per agent type, as well
        // as independent modifiers. Preserve component order for the
        // references encoded by SceneCompiler, including disabled parts.
        static void AddNavigationPart(JObject node,string name,JObject part)
        {
            if(node[name] is JArray parts)parts.Add(part);
            else if(node[name] is JObject first)node[name]=new JArray(first,part);
            else node[name]=part;
        }

        void ExportNavigation(string path)
        {
            if(!scripts.BuildsNavMesh)
                foreach(var missing in unbakedSurfaces)
                    report.Warn("PS176",missing,"NavMeshSurface has no baked NavMeshData. Bake this surface before export or supply data from a script.");
            var all=NavMesh.CalculateTriangulation();
            var settings=new JArray();
            for(int i=0;i<NavMesh.GetSettingsCount();i++)settings.Add(NavSettings(NavMesh.GetSettingsByIndex(i)));
            var costs=new JArray();
            for(int i=0;i<32;i++)costs.Add(NavMesh.GetAreaCost(i));
            var names=new JObject();
            foreach(var name in NavMesh.GetAreaNames())names[name]=NavMesh.GetAreaFromName(name);
            var library=new JArray();
            var config=new JObject{{"assets",library},{"settings",settings},{"costs",costs},{"names",names},
                {"iterations",NavMesh.pathfindingIterationsPerFrame},{"prediction",NavMesh.avoidancePredictionTime}};
            if(scripts.UsesNavQueries)config["queries"]=true;
            if(scripts.BuildsNavMesh||scripts.CollectsNavMesh){
                if(scripts.BuildsNavMesh)config["builder"]=true;
                else config["collector"]=true;
                var nodes=(JArray)data["nodes"];
                for(int i=0;i<objects.Count;i++){
                    if(nodes[i]["shapes"] is not JArray shapes)continue;
                    var models=objects[i].GetComponents<MeshCollider>().Where(item=>item.sharedMesh).ToArray();
                    int ordinal=0;
                    foreach(var entry in shapes.OfType<JObject>()){
                        if((string)entry["kind"]!="MeshCollider"||ordinal>=models.Length)continue;
                        entry["navMeshSource"]=EditableId(models[ordinal++].sharedMesh,PathOf(objects[i]));
                    }
                }
                if(scripts.BuildsNavMesh&&!options.native)
                    report.Error("PS177",path,"Runtime NavMesh builds need the native module. Enable native modules or bake before export.");
            }
            data["navMesh"]=config;
            float top=all.vertices.Length==0?0:all.vertices.Max(v=>v.y);
            int defaultAgent=NavMesh.GetSettingsCount()==0?0:NavMesh.GetSettingsByIndex(0).agentTypeID;
            foreach(var asset in navAssets){
                var bounds=asset.sourceBounds;
                float floor=top+8;
                var offset=Vector3.up*Mathf.Ceil(floor+Mathf.Abs(bounds.center.y)+bounds.extents.y+8);
                var probe=NavMesh.AddNavMeshData(asset,offset,Quaternion.identity);
                NavMeshTriangulation sample;
                JObject mesh;
                if(!navAgentIds.TryGetValue(asset,out int agent))agent=defaultAgent;
                try{
                    if(!probe.valid)throw new NotSupportedException("Unity did not register the navigation bake.");
                    sample=NavMesh.CalculateTriangulation();
                    mesh=NavGeometry(sample,offset,floor,agent);
#if UNITY_6000_7_OR_NEWER
                    CaptureNavPolygons(mesh,sample,probe,offset,floor,agent);
#endif
                }catch(NotSupportedException ex){report.Error("PS176",path,ex.Message);return;}
                finally{if(probe.valid)probe.Remove();}
                try{
                    mesh["name"]=asset.name;
                    mesh["position"]=V(asset.position);mesh["rotation"]=V(asset.rotation);
                    mesh["center"]=V(bounds.center);mesh["size"]=V(bounds.size);
                    if(mesh["indices"].Count()!=sample.indices.Length-all.indices.Length){
                        // Unity can apply pending obstacle carving during the
                        // registration above. Compare with the settled scene
                        // after unloading only the temporary instance.
                        all=NavMesh.CalculateTriangulation();
                        if(mesh["indices"].Count()!=sample.indices.Length-all.indices.Length||
                           all.vertices.Any(v=>v.y>=floor))
                            throw new NotSupportedException("Unity could not isolate this navigation surface in the loaded scene.");
                    }
                    if(!mesh["indices"].HasValues)report.Warn("PS176",path,"The navigation bake for "+asset.name+" has no triangles.");
                    library.Add(mesh);
                }catch(NotSupportedException ex){report.Error("PS176",path,ex.Message);return;}
            }
            if(!hasNavSurfaces&&all.indices.Length>0){
                if(SceneManager.sceneCount!=1||Bundled)
                    report.Warn("PS176",path,"Unowned navigation geometry in multiple scenes is ambiguous. Use a baked NavMeshSurface per scene.");
                else{
                    try{
                        var raw=NavGeometry(all,Vector3.zero,float.NegativeInfinity,defaultAgent);
#if UNITY_6000_7_OR_NEWER
                        CaptureNavPolygons(raw,all,default,Vector3.zero,float.NegativeInfinity,defaultAgent);
#endif
                        config["world"]=raw;
                    }
                    catch(NotSupportedException ex){report.Error("PS176",path,ex.Message);}
                }
            }
            // A source tag or a settings inspector can run without any walkable mesh.
            if((hasNavAgents||scripts.QueriesNavigation)&&library.Count==0&&config["world"]==null&&
                !hasNavSurfaces&&!scripts.BuildsNavMesh&&!scripts.CollectsNavMesh)
                report.Warn("PS176",path,"No baked navigation data is available. Bake a NavMeshSurface or assign a NavMeshData asset.");
        }
    }
}
