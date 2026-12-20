using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PolySpecs.Editor
{
    // The relative registration order of equal-priority components can
    // change during BuildPlayer. In prepared builds recover that order
    // from the actual serialized scene, without launching any game code.
    // Ignore offsets, names, identities and path IDs outside this export.
    internal sealed class PlayerOrder
    {
        // Unity Class ID Reference. Only read the Component owner PPtr.
        // PhysX registers actors and constraints in file order, which affects
        // solver partitioning even when all initial transforms are identical.
        static readonly Dictionary<int,Type> PhysicsTypes=new Dictionary<int,Type>{
            {50,typeof(Rigidbody2D)},{58,typeof(CircleCollider2D)},{60,typeof(PolygonCollider2D)},
            {61,typeof(BoxCollider2D)},{66,typeof(CompositeCollider2D)},{68,typeof(EdgeCollider2D)},
            {70,typeof(CapsuleCollider2D)},{19719996,typeof(UnityEngine.Tilemaps.TilemapCollider2D)},
            {893571522,typeof(CustomCollider2D)},{231,typeof(SpringJoint2D)},{232,typeof(DistanceJoint2D)},
            {233,typeof(HingeJoint2D)},{234,typeof(SliderJoint2D)},{235,typeof(WheelJoint2D)},
            {254,typeof(RelativeJoint2D)},{255,typeof(FixedJoint2D)},{256,typeof(FrictionJoint2D)},
            {257,typeof(TargetJoint2D)},
            {54,typeof(Rigidbody)},{59,typeof(HingeJoint)},{64,typeof(MeshCollider)},
            {65,typeof(BoxCollider)},{135,typeof(SphereCollider)},{136,typeof(CapsuleCollider)},
            {138,typeof(FixedJoint)},{143,typeof(CharacterController)},{144,typeof(CharacterJoint)},
            {145,typeof(SpringJoint)},{146,typeof(WheelCollider)},{153,typeof(ConfigurableJoint)},{154,typeof(TerrainCollider)}
        };
        // Read the same class IDs in text scenes and binary player levels.
        // A component outside these families is never a 3D registration.
        static readonly Dictionary<Type,int> ComponentClasses=PhysicsTypes.ToDictionary(pair=>pair.Value,pair=>pair.Key);
        internal static int ComponentClass(Component value)=>
            value is RectTransform?224:value is Transform?4:value is MonoBehaviour?114:
            value&&ComponentClasses.TryGetValue(value.GetType(),out var id)?id:0;
        static readonly Dictionary<Type,int> SpatialClasses=PhysicsTypes.Where(pair=>
            pair.Value==typeof(Rigidbody)||typeof(Collider).IsAssignableFrom(pair.Value)||
            typeof(Joint).IsAssignableFrom(pair.Value)).ToDictionary(pair=>pair.Value,pair=>pair.Key);
        internal static int SpatialClass(Component instance)=>
            instance!=null&&SpatialClasses.TryGetValue(instance.GetType(),out var id)?id:0;
        internal static bool SavedClass(int id)=>id==114||
            PhysicsTypes.TryGetValue(id,out var type)&&SpatialClasses.ContainsKey(type);

        static string Key(Type type)=>ScriptCompiler.ModuleName(type.Assembly)+"|"+type.FullName;
        sealed class Entry
        {
            public string name;
            public long[] components;
            public long[] children;
            public bool root;
            public long transform;
            public (Vector3 position,Quaternion rotation,Vector3 scale) pose;
        }
        sealed class Level
        {
            public readonly Dictionary<long,Entry> nodes=new Dictionary<long,Entry>();
            public readonly Dictionary<long,(long owner,string type)> registrations=new Dictionary<long,(long,string)>();
            public readonly Dictionary<long,long> owners=new Dictionary<long,long>();
        }
        readonly Dictionary<string,Level> levels=new Dictionary<string,Level>(StringComparer.Ordinal);

        // Unity 6.2 and 6.7 uncompressed macOS players share these fields
        // in SerializedFile 22 and 26. The header stores big-endian offsets,
        // while the object data uses little-endian values.
        // Read only object tables, identity fields and hierarchy edges.
        // A version or layout mismatch invalidates this optimization.
        sealed class Table : IDisposable
        {
            readonly BinaryReader reader;
            long end;
            internal Table(string path)
            {
                reader=new BinaryReader(File.OpenRead(path),new UTF8Encoding(false,true));
                end=reader.BaseStream.Length;
            }
            public void Dispose()=>reader.Dispose();
            long Position=>reader.BaseStream.Position;
            void Require(bool ok)
            {
                if(!ok)throw new InvalidDataException("Unrecognized player scene layout.");
            }
            void Seek(long position)
            {
                Require(position>=0&&position<=end);
                reader.BaseStream.Position=position;
            }
            void Align()=>Seek((Position+3)&~3L);
            void Skip(long n)=>Seek(checked(Position+n));
            int Count(int size,int max=1_000_000)
            {
                int n=reader.ReadInt32();
                Require(n>=0&&n<=max&&n*(long)size<=end-Position);
                return n;
            }
            long Big(int bytes)
            {
                long value=0;
                for(int i=0;i<bytes;i++)value=(value<<8)|reader.ReadByte();
                return value;
            }
            string Name()
            {
                int n=Count(1);
                var name=new UTF8Encoding(false,true).GetString(reader.ReadBytes(n));
                Align();
                return name;
            }
            string CString()
            {
                var b=new List<byte>();
                for(int i=0;i<4096&&Position<end;i++){
                    byte v=reader.ReadByte();
                    if(v==0)return Encoding.UTF8.GetString(b.ToArray());
                    b.Add(v);
                }
                throw new InvalidDataException("Unreadable player scene identifier.");
            }
            Vector3 Vector()=>new Vector3(reader.ReadSingle(),reader.ReadSingle(),reader.ReadSingle());
            Quaternion Rotation()=>new Quaternion(reader.ReadSingle(),reader.ReadSingle(),reader.ReadSingle(),reader.ReadSingle());
            long Pointer(int file=0)
            {
                Require(reader.ReadInt32()==file);
                return reader.ReadInt64();
            }
            long[] Pointers()
            {
                var result=new long[Count(12)];
                for(int i=0;i<result.Length;i++)result[i]=Pointer();
                return result;
            }
            internal void Read(Level scene,Dictionary<long,string> classes)
            {
                Seek(8);
                long format=Big(4);
                Require(format==22||format==26);
                Seek(16);
                Require(reader.ReadByte()==0);
                Seek(24);
                Require(Big(8)==end);
                long data=Big(8);
                Require(data>=48&&data<=end);
                long length=end;
                end=data;
                Seek(48);
                Require(CString()==Application.unityVersion);
                Skip(4);
                Require(reader.ReadByte()==0);
                var types=new int[Count(23,65536)];
                for(int i=0;i<types.Length;i++){
                    int id=types[i]=reader.ReadInt32();
                    Require(id>=0);
                    Skip(id==114?35:19);
                }
                var rows=new List<(long id,int type,long start,long end)>();
                int count=Count(24);
                for(int i=0;i<count;i++){
                    Align();
                    long id=reader.ReadInt64(),start=checked(data+reader.ReadInt64());
                    long stop=checked(start+reader.ReadUInt32());
                    int t=reader.ReadInt32();
                    Require(t>=0&&t<types.Length&&start>=data&&stop<=length&&id!=0);
                    int type=types[t];
                    if(scene==null?type==115:type==1||type==4||type==224||type==114||PhysicsTypes.ContainsKey(type))
                        rows.Add((id,type,start,stop));
                }
                // Resolve the external file index from this level's table.
                int global=0;
                if(scene!=null){
                    int ids=Count(12);
                    if(ids!=0){Skip(4);Align();Skip(12L*ids-4);}
                    int files=Count(22,65536);
                    for(int i=1;i<=files;i++){
                        CString();Skip(20);
                        if(CString()=="globalgamemanagers.assets")global=i;
                    }
                }
                var transforms=new List<(long id,long[] children,bool root,Vector3 position,Quaternion rotation,Vector3 scale)>();
                foreach(var row in rows){
                    end=row.end;
                    Seek(row.start);
                    if(row.type==115){
                        Name();Skip(20);
                        string name=Name(),ns=Name(),assembly=Name();
                        classes.Add(row.id,assembly+"|"+(ns.Length==0?name:ns+"."+name));
                    }else if(row.type==1){
                        var components=Pointers();
                        Skip(4);
                        scene.nodes.Add(row.id,new Entry{name=Name(),components=components});
                    }else if(PhysicsTypes.TryGetValue(row.type,out var native)){
                        long owner=Pointer();
                        if(owner!=0)scene.registrations.Add(row.id,(owner,Key(native)));
                    }else if(row.type==114){
                        long owner=Pointer();
                        Skip(4);
                        int file=reader.ReadInt32();
                        long script=reader.ReadInt64();
                        // A missing behaviour has a null script pointer. It
                        // carries no rank, but the other components still do.
                        Require(Position<=end);
                        if(file==0&&script==0)continue;
                        Require(global!=0&&global==file&&script!=0);
                        string type=classes[script];
                        if(owner!=0)scene.registrations.Add(row.id,(owner,type));
                    }else{
                        scene.owners.Add(row.id,Pointer());
                        var rotation=Rotation();
                        var position=Vector();
                        var scale=Vector();
                        transforms.Add((row.id,Pointers(),Pointer()==0,position,rotation,scale));
                    }
                    Require(Position<=end);
                }
                foreach(var t in transforms){
                    var node=scene.nodes[scene.owners[t.id]];
                    Require(node.children==null);
                    node.children=t.children.Select(id=>scene.owners[id]).ToArray();
                    node.root=t.root;
                    node.transform=t.id;
                    if(t.root)node.pose=(t.position,t.rotation,t.scale);
                }
            }
        }

        internal void Read(string player,string[] scenes,BuildReport report)
        {
            string dir=player.EndsWith(".app",StringComparison.Ordinal)?
                Path.Combine(player,"Contents","Resources","Data"):Path.Combine(Path.GetDirectoryName(player),
                    Path.GetFileNameWithoutExtension(player)+"_Data");
            var classes=new Dictionary<long,string>();
            int current=-1;
            try{
                using(var table=new Table(Path.Combine(dir,"globalgamemanagers.assets")))table.Read(null,classes);
                for(current=0;current<scenes.Length;current++){
                    var level=new Level();
                    using(var table=new Table(Path.Combine(dir,"level"+current)))table.Read(level,classes);
                    levels.Add(scenes[current],level);
                }
            }catch(Exception e) when(e is IOException||e is ArgumentException||e is KeyNotFoundException||
                e is InvalidDataException||e is OverflowException||e is UnauthorizedAccessException){
                report.Warn("PS350",current<0?"Unity player":scenes[current],
                    "The player object table could not be verified ("+e.GetType().Name+"). Affected scenes use default tie-breaks for equal-priority scripts and hierarchy order for physics registration. Set Script Execution Order for required dependencies.");
            }
        }

        // Resolve same-name children in sibling order and repeated scripts
        // in component order. Ambiguous roots and build-time changes must
        // never transfer a rank from a different type or object.
        internal Dictionary<Component,long> Resolve(Scene scene,Dictionary<Transform,long> rootsByTransform=null)
        {
            if(!levels.TryGetValue(scene.path,out var level))return null;
            var ranks=new Dictionary<Component,long>();
            var rootIds=rootsByTransform!=null?new Dictionary<Transform,long>():null;
            var pending=new Stack<(Transform transform,long id)>();
            var roots=level.nodes.Where(pair=>pair.Value.root).ToLookup(x=>x.Value.name,x=>x.Key);
            foreach(var group in scene.GetRootGameObjects().GroupBy(g=>g.name)){
                var ids=roots[group.Key].ToArray();
                if(ids.Length!=group.Count())continue;
                if(ids.Length==1){
                    pending.Push((group.First().transform,ids[0]));
                    continue;
                }
                // A player object table does not preserve root sibling
                // order. Require an exact one-to-one set of local poses
                // before accepting a group of identical names. Never
                // guess by nearest position or by serialized object ID.
                var byPose=ids.ToLookup(id=>level.nodes[id].pose);
                var resolved=new Dictionary<long,Transform>();
                foreach(var go in group){
                    var t=go.transform;
                    var matches=byPose[(t.localPosition,t.localRotation,t.localScale)];
                    if(matches.Count()!=1||!resolved.TryAdd(matches.First(),t))break;
                }
                if(resolved.Count==ids.Length)
                    foreach(var match in resolved)pending.Push((match.Value,match.Key));
            }
            var seen=new HashSet<long>();
            while(pending.Count!=0){
                var (t,id)=pending.Pop();
                if(!seen.Add(id))return null;
                var node=level.nodes[id];
                if(node.root&&rootIds!=null)rootIds.Add(t,node.transform);
                var registrations=node.components.Where(x=>level.registrations.TryGetValue(x,out var s)&&s.owner==id)
                    .ToLookup(x=>level.registrations[x].type);
                foreach(var group in t.GetComponents<Component>().Where(b=>b&&
                    (b is MonoBehaviour||b is Rigidbody||b is Collider||b is Joint||
                     b is Rigidbody2D||b is Collider2D||b is Joint2D)).GroupBy(b=>b.GetType())){
                    string key=Key(group.Key);
                    var ids=registrations[key].ToArray();
                    if(ids.Length!=group.Count())continue;
                    int i=0;
                    foreach(var b in group)ranks.Add(b,ids[i++]);
                }
                if(node.children==null||node.children.Length==0)continue;
                var links=node.children.ToLookup(x=>level.nodes[x].name);
                foreach(var group in t.Cast<Transform>().GroupBy(x=>x.name)){
                    var ids=links[group.Key].ToArray();
                    if(group.Count()!=ids.Length)continue;
                    int i=0;
                    foreach(var child in group)pending.Push((child,ids[i++]));
                }
            }
            if(rootIds!=null)foreach(var entry in rootIds)rootsByTransform.Add(entry.Key,entry.Value);
            return ranks;
        }
    }
}
