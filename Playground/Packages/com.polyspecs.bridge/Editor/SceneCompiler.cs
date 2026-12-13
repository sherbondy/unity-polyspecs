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
using UnityEngine.UI;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly BuildOptions options;
        readonly BuildReport report;
        internal readonly ScriptCompiler scripts;
        readonly ISceneAdapter[] adapters;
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
            scripts=new ScriptCompiler(report);
            inputs=new ActionCatalog(report);
            adapters=TypeCache.GetTypesDerivedFrom<ISceneAdapter>().Where(t=>!t.IsAbstract&&!t.IsInterface)
                .OrderBy(t=>t.FullName,StringComparer.Ordinal).Select(t=>(ISceneAdapter)Activator.CreateInstance(t)).ToArray();
            var active=SceneManager.GetActiveScene();
            bool Included(Component c)=>c.gameObject.scene==active||live&&c.gameObject.scene.isLoaded;
            var volumes=Object.FindObjectsByType<PolyVolume>(FindObjectsSortMode.InstanceID)
                .Where(c=>c.enabled&&Included(c)).OrderByDescending(c=>c.gameObject.scene==active).ToArray();
            if(volumes.Length>1)report.Error("PS001","Scene","Only one active PolyVolume is allowed.");
            volume=volumes.FirstOrDefault();
            camera=Object.FindObjectsByType<Camera>(FindObjectsSortMode.InstanceID)
                .Where(c=>c.enabled&&Included(c)).OrderByDescending(c=>c.gameObject.scene==active)
                .ThenByDescending(c=>c.CompareTag("MainCamera")).ThenByDescending(c=>c.depth).FirstOrDefault();
            assets=new AssetCompiler(report,volume?Math.Min(volume.textureLimit,opts.textureLimit):opts.textureLimit);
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
            ids[t]=live?t.gameObject.GetInstanceID():objects.Count+1;
            objects.Add(t);
            for(int i=0;i<t.childCount;i++)Visit(t.GetChild(i));
        }
        internal int Id(Transform t)=>t && ids.TryGetValue(t,out var id)?id:0;
        internal void Capture()
        {
            var scene=SceneManager.GetActiveScene();
            report.scene=scene.name;report.mode=options.mode.ToString();report.unity=Application.unityVersion;
            report.budgetBytes=options.Budget; report.packageId=options.packageId;
            report.textureLimit=assets.Limit;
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
            if(volume&&(!float.IsFinite(volume.centimetersPerUnit)||volume.centimetersPerUnit<=0||volume.ticksPerSecond<15||volume.ticksPerSecond>120))
                report.Error("PS005",volume.name,"Choose positive physical scale and 15–120 simulation ticks per second.");
            if(!camera)report.Warn("PS002",scene.name,"No camera. Centering the scene two meters ahead.");
            bool align=camera&&(!volume||volume.alignCamera);
            float scale=volume?volume.centimetersPerUnit:100;
            var origin=align?camera.transform.position:new Vector3(0,0,-200/scale);
            var rotation=align?camera.transform.rotation:Quaternion.identity;
            if(camera&&camera.orthographic&&align)
            {
                float target=Mathf.Max(.01f,camera.orthographicSize)*3;
                origin=camera.transform.position+camera.transform.forward*(Mathf.Abs(Vector3.Dot(camera.transform.forward,-camera.transform.position))-target);
                report.Warn("PS003",camera.name,"Orthographic camera mapped to a perspective volume through the scene origin.");
            }
            if(volume&&!volume.alignCamera)origin=Vector3.zero;
            data["v"]=1;data["name"]=scene.name;data["scale"]=scale;data["offset"]=V(volume?volume.offset:Vector3.zero);
            data["followCamera"]=volume&&volume.followCamera&&align&&camera&&!camera.orthographic;
            data["followViewer"]=volume&&volume.followViewer;
            data["origin"]=V(origin);data["rotation"]=V(rotation);
            data["gravity"]=V(Physics.gravity);data["gravity2D"]=V(Physics2D.gravity);
            if(!Physics.queriesHitTriggers)data["queriesHitTriggers"]=false;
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
            if(allowed3D.Any(i=>i!=-1))data["matrix"]=new JArray(allowed3D);
            if(allowed2D.Any(i=>i!=-1))data["matrix2D"]=new JArray(allowed2D);
            data["dt"]=volume?1f/volume.ticksPerSecond:Time.fixedDeltaTime;
            data["camera"]=camera?Id(camera.transform):0;
            data["fov"]=camera?camera.fieldOfView:40f;
            data["aspect"]=camera?camera.aspect:1.5f;
            data["ortho"]=camera&&camera.orthographic?camera.orthographicSize:0;
            data["nodes"]=new JArray();
            var nodes=(JArray)data["nodes"];
            for(int i=0;i<objects.Count;i++)
            {
                var t=objects[i];
                try{nodes.Add(Node(t));}
                catch(Exception e){report.Error("PS004",PathOf(t),e.GetType().Name+" "+e.Message);}
            }
            report.objects=nodes.Count;
            if(options.mode==BuildMode.Standalone)
            {
                program=scripts.Compile();
                if(scripts.UsesAnimator)data["animation"]=true;
                if(scripts.UsesLines)data["lines"]=true;
                data["types"]=scripts.types;
                data["init"]=scripts.initializers;
                data["statics"]=scripts.staticFields;
                data["symbols"]=scripts.symbols;
                if(program.Contains("\"Material\"")||program.Contains("\"Shader\"")||program.Contains("\"MaterialPropertyBlock\""))
                {
                    var properties=new JObject();
                    foreach(string key in new[]{"_Color","_BaseColor","_MainTex","_BaseMap","_Metallic","_Smoothness","_Glossiness"})
                        properties[key]=Shader.PropertyToID(key);
                    data["shaderProperties"]=properties;
                }
                if(scripts.UsesInput||inputs.data.Count>0)data["input"]=inputs.data;
                if((scripts.UsesHands||inputs.hands)&&data["xr"]==null)data["xr"]=new JObject{{"hands",true}};
                if(scripts.types["$primitive"]!=null)
                {
                    var primitives=new JObject();
                    foreach(PrimitiveType shape in Enum.GetValues(typeof(PrimitiveType)))
                    {
                        var go=GameObject.CreatePrimitive(shape);
                        try{primitives[((int)shape).ToString()]=assets.MeshParts(go.GetComponent<MeshFilter>().sharedMesh,Array.Empty<Material>(),shape.ToString());}
                        finally{Object.DestroyImmediate(go);}
                    }
                    data["primitives"]=primitives;
                }
            }
            foreach(var finalizer in adapters.OfType<ISceneFinalizer>())finalizer.Complete(this);
            if(!live&&nodes.Count>16384)report.Error("PS124",scene.name,"Over 16,384 objects. Split the scene or exclude unused roots.");
            if(!live&&nodes.Where((n,i)=>n["prefab"]==null&&objects[i].gameObject.activeInHierarchy)
                .Sum(n=>(n["shapes"] as JArray)?.Count(shape=>(bool?)shape["enabled"]!=false)??0)>1024)
                report.Error("PS123",scene.name,"More than 1,024 active collision shapes. Split the scene or reduce the collider count.");
            data["meshes"]=assets.meshes;data["textures"]=assets.textures;
            if(assets.sprites.Count>0)data["sprites"]=assets.sprites;
            if(assets.textureInfo.Count>0)data["textureInfo"]=assets.textureInfo;
        }
        internal IReadOnlyList<Transform> Objects=>objects;
        static IEnumerable<Type> Owners(Type type)
        {
            for(var c=type;c!=typeof(MonoBehaviour)&&c!=null;c=c.BaseType)yield return c;
        }
        internal static JObject LineState(LineRenderer line)
        {
            if(line.positionCount>16384)throw new InvalidOperationException("LineRenderer exceeds 16384 points.");
            var points=new Vector3[line.positionCount];line.GetPositions(points);
            var widths=new JArray();var colors=new JArray();
            var curve=line.widthCurve;var gradient=line.colorGradient;
            // Keep a linear curve and two-stop gradient compact. Sample other
            // profiles so the Lens has no dependency on Unity curve objects.
            int steps=curve.length<=2&&curve.keys.All(k=>k.inTangent==0&&k.outTangent==0)&&line.startWidth==line.endWidth?1:32;
            for(int i=0;i<=steps;i++)widths.Add(curve.Evaluate(i/(float)steps));
            steps=gradient.colorKeys.Length<=2&&gradient.alphaKeys.Length<=2&&gradient.mode==GradientMode.Blend&&
                gradient.colorKeys.First().time==0&&gradient.colorKeys.Last().time==1&&
                gradient.alphaKeys.First().time==0&&gradient.alphaKeys.Last().time==1?1:32;
            for(int i=0;i<=steps;i++)colors.Add(V(gradient.Evaluate(i/(float)steps)));
            return new JObject{{"points",new JArray(points.Select(V))},{"widths",widths},{"colors",colors},
                {"width",line.widthMultiplier},{"world",line.useWorldSpace},{"loop",line.loop},
                {"localZ",line.alignment==LineAlignment.TransformZ},{"tile",line.textureMode==LineTextureMode.Tile}};
        }
        internal JObject Node(Transform t)
        {
            var go=t.gameObject;var path=PathOf(t);
            var n=new JObject {
                {"id",Id(t)},{"parent",Id(t.parent)},{"name",go.name},{"active",go.activeSelf},
                {"p",V(t.localPosition)},{"q",V(t.localRotation)},{"s",V(t.localScale)},{"tag",go.tag},{"layer",go.layer}
            };
            if(templates.Contains(t))n["prefab"]=true;
            if(t is RectTransform rect)n["rect"]=new JArray(rect.rect.xMin,rect.rect.yMin,rect.rect.width,rect.rect.height);
            if(go.TryGetComponent<Canvas>(out var canvas)&&canvas.isRootCanvas&&canvas.renderMode!=RenderMode.WorldSpace)
            {
                var rt=(RectTransform)t;
                float units=1.0f/Mathf.Max(1,rt.rect.width);
                n["p"]=V(camera?camera.transform.position+camera.transform.forward*1.6f:Vector3.zero);
                n["q"]=V(camera?camera.transform.rotation:Quaternion.identity);
                n["s"]=V(Vector3.one*units);
                report.Warn("PS110",path,"Screen canvas baked as a one-unit world panel. Prefer a world-space Canvas.");
            }
            if(go.TryGetComponent<Renderer>(out var renderer))
            {
                n["visible"]=renderer.enabled;
                if(renderer.sortingOrder!=0)n["order"]=renderer.sortingOrder;
                if(renderer is SpriteRenderer||renderer is MeshRenderer||renderer is SkinnedMeshRenderer)
                    n["bounds"]=new JObject{{"center",V(renderer.localBounds.center)},{"size",V(renderer.localBounds.size)}};
            }
            if(go.TryGetComponent<TextMesh>(out var txt))
                Label(n,txt.text,txt.color,txt.characterSize*(txt.fontSize>0?txt.fontSize:14)*.1f,"TextMesh");
            else if(go.TryGetComponent<TMP_Text>(out var tmp))
                Label(n,tmp.text,tmp.color,tmp.fontSize*(tmp is TextMeshPro?.1f:1f),"TMPro.TMP_Text");
            else if(go.TryGetComponent<Text>(out var ui))
                Label(n,ui.text,ui.color,ui.fontSize,"UI.Text");
            else if(go.TryGetComponent<Image>(out var image))
            {
                n["parts"]=assets.Quad(image.rectTransform.rect,image.color,live?image.overrideSprite:image.sprite);
                n["kind"]="UI.Image";n["visible"]=image.enabled;

            }
            else if(renderer is SpriteRenderer sr)
            {
                if(sr.drawMode!=SpriteDrawMode.Simple)
                    report.Warn("PS126",path,"Sliced and tiled SpriteRenderers export their base sprite.");
                n["kind"]="SpriteRenderer";n["parts"]=assets.SpriteParts(sr.sprite,sr.color);
                n["sprite"]=assets.SpriteId(sr.sprite);
                n["flipX"]=sr.flipX;n["flipY"]=sr.flipY;n["order"]=sr.sortingOrder;
            }
            else if(renderer is SkinnedMeshRenderer sk&&sk.sharedMesh)Skin(n,sk,path);
            else if(renderer is MeshRenderer mr&&go.TryGetComponent<MeshFilter>(out var mf))
            {
                n["kind"]="MeshRenderer";
                n["parts"]=assets.MeshParts(mf.sharedMesh,mr.sharedMaterials,path);
            }
            else if(renderer is LineRenderer line)
            {
                if(line.positionCount>16384)
                    report.Error("PS140",path,"Split the line into at most 16384 points per renderer.");
                else {
                    n["kind"]="LineRenderer";n["line"]=LineState(line);
                    n["parts"]=new JArray(assets.Surface(line.sharedMaterial,path));
                    data["lines"]=true;
                    if(line.numCapVertices>0||line.numCornerVertices>0||line.sharedMaterials.Length>1||
                       line.textureMode!=LineTextureMode.Stretch&&line.textureMode!=LineTextureMode.Tile||
                       line.sharedMaterial&&line.startColor!=line.endColor&&
                       (line.sharedMaterial.HasProperty("_BaseMap")&&line.sharedMaterial.GetTexture("_BaseMap")||
                        line.sharedMaterial.HasProperty("_MainTex")&&line.sharedMaterial.GetTexture("_MainTex")))
                        report.Warn("PS113",path,"Lines use one surface and a ribbon with square joins. Textured gradients use one tint. Check caps, corners and UVs.");
                }
            }
            else if(renderer)report.Warn("PS114",path,renderer.GetType().Name+" has no visual binding.");
            if(go.TryGetComponent<Light>(out var light))
                n["light"]=new JObject{{"type",light.type.ToString()},{"color",V(light.color)},{"intensity",light.intensity},{"range",light.range},{"enabled",light.enabled}};
            if(go.TryGetComponent<AudioSource>(out var sound))
            {
                if(live)report.Warn("PS115",path,"Live preview plays audio on the Unity host.");
                else n["sound"]=new JObject{{"clip",assets.Sound(sound.clip)},{"volume",sound.volume},{"pitch",sound.pitch},{"loop",sound.loop},{"auto",sound.playOnAwake}};
            }
            if(go.TryGetComponent<Camera>(out _))n["camera"]=true;
            CaptureUI(n,go,path);
            PhysicsState(n,go,path);
            AnimationState(n,go,path);
            foreach(var c in go.GetComponents<Component>())
            {
                if(!c){
                    if(options.mode==BuildMode.Standalone)report.Error("PS200",path,"Missing component or MonoBehaviour script.");
                    else report.Warn("PS200",path,"Missing component or MonoBehaviour script.");
                    continue;
                }
                var type=c.GetType();
                if(c is UnityEngine.InputSystem.PlayerInput player){
                    if(Standalone)inputs.Player(player,n,path);
                    continue;
                }
                if(c is MonoBehaviour&&adapters.Any(adapter=>adapter.Capture(c,n,this,path)))continue;
                if(c is Terrain||c is ParticleSystem||c is Joint||c is Joint2D||c is Rigidbody2D&&go.GetComponent<Rigidbody>()||c is LODGroup||type.Name=="UIDocument")
                    report.Warn("PS117",path,type.Name+" needs a custom adapter or baking.");
                if(!(c is MonoBehaviour behaviour)||c is PolyVolume||c is PolyIgnore||c is UnityEngine.EventSystems.UIBehaviour||c is TMP_Text)continue;
                var assembly=type.Assembly.GetName().Name;
                if(assembly.StartsWith("Unity.RenderPipelines.")||assembly=="Unity.TextMeshPro")continue;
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
                scripts.Register(type);
                var fields=CaptureFields(behaviour,typeof(MonoBehaviour),path);
                var list=(JArray)n["scripts"]??new JArray();
                list.Add(new JObject{{"type",TypeKey(type)},{"enabled",behaviour.enabled},{"fields",fields}});
                if(n["scripts"]==null)n["scripts"]=list;
                report.scripts++;
            }
            return n;
        }
        static void Label(JObject node,string text,Color color,float size,string type)
        {
            node["kind"]=type;node["label"]=new JObject{{"text",text},{"color",V(color)},{"size",size}};
        }
        void PhysicsState(JObject n,GameObject go,string path)
        {
            if(go.TryGetComponent<Rigidbody>(out var b))
                n["body"]=new JObject{{"mass",b.mass},{"maxAngularVelocity",b.maxAngularVelocity},{"kinematic",b.isKinematic},{"detect",b.detectCollisions},{"continuous",b.collisionDetectionMode!=CollisionDetectionMode.Discrete},{"gravity",b.useGravity?1:0},{"drag",b.linearDamping},{"angularDrag",b.angularDamping},{"constraints",(int)b.constraints}};
            else if(go.TryGetComponent<Rigidbody2D>(out var b2))
                n["body"]=new JObject{{"mass",b2.mass},{"kinematic",b2.bodyType!=RigidbodyType2D.Dynamic},{"bodyType",(int)b2.bodyType},{"simulated",b2.simulated},{"continuous",b2.collisionDetectionMode==CollisionDetectionMode2D.Continuous},{"gravity",b2.gravityScale},{"drag",b2.linearDamping},{"angularDrag",b2.angularDamping},{"d2",true},{"constraints",(int)b2.constraints}};
            var shapes=new JArray();
            foreach(var c in go.GetComponents<Collider>())
            {
                Vector3 center,size;bool sphere=false;
                if(c is BoxCollider box){center=box.center;size=box.size;}
                else if(c is SphereCollider ball){center=ball.center;size=Vector3.one*ball.radius*2;sphere=true;}
                else if(c is CapsuleCollider cap){center=cap.center;size=Vector3.one*cap.radius*2;size[cap.direction]=cap.height;}
                else if(c is MeshCollider mc&&mc.sharedMesh){center=mc.sharedMesh.bounds.center;size=mc.sharedMesh.bounds.size;report.Warn("PS121",path,"Mesh collider uses its bounds.");}
                else{report.Warn("PS122",path,"Skipped "+c.GetType().Name);continue;}
                var shape=Shape(center,size,sphere,c.isTrigger,c.enabled,c.sharedMaterial?c.sharedMaterial.bounciness:0,false);
                shape["kind"]=c.GetType().Name;
                if(c is CapsuleCollider capsule)shape["capsule"]=capsule.direction;
                shapes.Add(shape);
            }
            foreach(var c in go.GetComponents<Collider2D>())
            {
                Vector2 size;
                if(c is BoxCollider2D box)size=box.size;
                else if(c is CircleCollider2D circle)size=Vector2.one*circle.radius*2;
                else if(c is CapsuleCollider2D cap)size=cap.size;
                else{report.Warn("PS122",path,"Skipped "+c.GetType().Name);continue;}
                var shape=Shape(c.offset,new Vector3(size.x,size.y,1),c is CircleCollider2D,c.isTrigger,c.enabled,c.sharedMaterial?c.sharedMaterial.bounciness:0,true);
                shape["kind"]=c.GetType().Name;
                if(c is BoxCollider2D rounded&&rounded.edgeRadius>0){
                    shape["edge"]=rounded.edgeRadius;report.Warn("PS125",path,"Rounded box edges apply to closest-point queries only.");
                }
                if(c is CapsuleCollider2D capsule)shape["capsule"]=capsule.direction==CapsuleDirection2D.Horizontal?0:1;
                shapes.Add(shape);
            }
            if(shapes.Count>0)n["shapes"]=shapes;
        }
        static JObject Shape(Vector3 center,Vector3 size,bool sphere,bool trigger,bool enabled,float bounce,bool d2)=>
            new JObject{{"center",V(center)},{"size",V(size)},{"sphere",sphere},{"trigger",trigger},{"enabled",enabled},{"bounce",bounce},{"d2",d2}};
        internal JToken Reference(Object o,string path)
        {
            if(!o)return JValue.CreateNull();
            if(o is AnimationClip clip)return new JObject{{"$type","AnimationClip"},{"name",clip.name},{"length",clip.length},{"isLooping",clip.isLooping}};
            if(o is AudioClip sound)return new JObject{{"$sound",assets.Sound(sound)}};
            if(o is Sprite sprite)return new JObject{{"$sprite",assets.SpriteId(sprite)}};
            if(o is Texture2D texture)return new JObject{{"$texture",assets.TextureId(texture)}};
            if(o is Material mat)return new JObject{{"$material",assets.Surface(mat,path)}};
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
            if(o.GetType().FullName=="PolySpecs.XR.SpecsGesture")
                token["$gesture"]=Array.IndexOf(go.GetComponents(o.GetType()),o);
            if(o is Collider||o is Collider2D)
            {
                var colliders=go.GetComponents<Collider>().Where(c=>c is BoxCollider||c is SphereCollider||
                        c is CapsuleCollider||c is MeshCollider mc&&mc.sharedMesh).Cast<Object>()
                    .Concat(go.GetComponents<Collider2D>().Where(c=>c is BoxCollider2D||c is CircleCollider2D||c is CapsuleCollider2D)).ToList();
                int index=colliders.IndexOf(o);
                if(index<0)throw new NotSupportedException("Unsupported collider reference "+o.name);
                token["$shape"]=index;
            }
            return token;
        }
        JToken Value(object value,string path,int depth)
        {
            if(value==null)return JValue.CreateNull();
            if(depth>8)throw new NotSupportedException("Nested field depth exceeds 8.");
            if(value is UnityEngine.InputSystem.InputAction||value is UnityEngine.InputSystem.InputActionProperty||
               value is UnityEngine.InputSystem.InputActionReference||value is UnityEngine.InputSystem.InputActionAsset||
               value is UnityEngine.InputSystem.InputActionMap)return inputs.Reference(value,path);
            if(value is Object obj)return Reference(obj,path);
            if(value is UnityEngine.Events.UnityEventBase signal)
                return new JObject{{"$event",Callbacks(path,signal)}};
            if(value is LayerMask mask)return mask.value;
            if(value is Vector3 v)return new JObject{{"$v",V(v)}};
            if(value is Vector2 v2)return new JObject{{"$v",V(v2)}};
            if(value is Quaternion q)return new JObject{{"$v",V(q)}};
            if(value is Color32 rgba)return new JObject{{"$c",new JArray(rgba.r,rgba.g,rgba.b,rgba.a)}};
            if(value is Color color)return new JObject{{"$c",V(color)}};
            if(value is string s)return s;
            if(value is bool b)return b?1:0;
            if(value.GetType().IsEnum)return Convert.ToInt32(value);
            if(value.GetType().IsPrimitive)return new JValue(value);
            if(value is IList list)
            {
                var a=new JArray();
                foreach(var x in list)a.Add(Value(x,path,depth+1));
                return a;
            }
            if(value.GetType().IsSerializable)
            {
                var fields=new JObject();
                foreach(var field in value.GetType().GetFields(BindingFlags.Instance|BindingFlags.Public))
                    fields[field.Name]=Value(field.GetValue(value),path,depth+1);
                return fields;
            }
            throw new NotSupportedException("Unsupported field type "+value.GetType());
        }
    }
}
