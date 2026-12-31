using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using Unity.Collections;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // A renderer may be absent or use a completely different LOD. Keep
        // physics in authored Unity coordinates, independent of draw chunks.
        readonly Dictionary<(Mesh,bool),int> collisionMeshIds=new Dictionary<(Mesh,bool),int>();
        void MeshSurface(JObject shape,MeshCollider collider,string path)
        {
            var mesh=collider.sharedMesh;
            var key=(mesh,collider.convex);
            if(collider.convex)shape["convex"]=true;
            if(!collisionMeshIds.TryGetValue(key,out var id))
            {
                try{
                    var surface=MeshCooker.Compile(mesh,collider.convex);
                    var assets=data["collisionMeshes"] as JArray;
                    if(assets==null)data["collisionMeshes"]=assets=new JArray();
                    id=assets.Count;
                    assets.Add(surface);
                }
                catch(Exception e) when(e is ArgumentException||e is InvalidOperationException||e is InvalidDataException||e is UnityException)
                {
                    report.Warn("PS121",path,"Mesh collider "+mesh.name+" uses bounds. "+e.Message);
                    return;
                }
                collisionMeshIds.Add(key,id);
            }
            shape["surface"]=id;
        }
    }

    // Precompute a shared local-space BVH in the Editor. Leaves retain
    // submesh-flattened triangle numbers, even if degenerate faces are skipped.
    internal static class MeshCooker
    {
        const int MaxVertices=131072,MaxTriangles=131072,LeafSize=8;
        struct Face
        {
            internal int a,b,c,number;
            internal Vector3 normal,mid;
            internal Face(int a,int b,int c,int number,Vector3[] vertices)
            {
                this.a=a;this.b=b;this.c=c;this.number=number;
                var p=vertices[a];var q=vertices[b];var r=vertices[c];
                var n=Vector3.Cross(q-p,r-p);
                normal=n.sqrMagnitude>1e-26f?n/n.magnitude:Vector3.zero;
                mid=(p+q+r)/3;
            }
        }
        struct Cell
        {
            internal Vector3 min,max;
            internal int start,count;
        }
        static void Require(bool valid,string reason)
        {
            if(!valid)throw new InvalidDataException(reason);
        }
        static bool Valid(float x)=>Mathf.Abs(x)<1e8f;
        static bool Valid(Vector3 p)=>Valid(p.x)&&Valid(p.y)&&Valid(p.z);

        // Bits 0..2 identify exposed edges, in source triangle order.
        // Derive this once in the Editor, including coincident UV seams.
        static int[] EdgeFlags(Face[] faces,Vector3[] positions)
        {
            var flags=Enumerable.Repeat(7,faces.Length).ToArray();
            var points=new Dictionary<Vector3,int>();
            var pairs=new Dictionary<(int,int),(int index,int edge)>();
            int Id(int i){
                var p=positions[i];if(!points.TryGetValue(p,out int id))points[p]=id=i;
                return id;
            }
            void Link(int index,int edge,int a,int b,int opposite)
            {
                int ia=Id(a),ib=Id(b);
                var key=ia<ib?(ia,ib):(ib,ia);
                if(!pairs.TryGetValue(key,out var first)){pairs[key]=(index,edge);return;}
                var f=faces[first.index];var e=positions[opposite]-positions[f.a];
                // Ignore nearly coplanar seams when choosing a separating
                // edge. The threshold is an angle in the unscaled mesh.
                float alignment=Vector3.Dot(f.normal,faces[index].normal);
                if(alignment<-.999f||alignment<Mathf.Cos(.1f)&&Vector3.Dot(f.normal,e)< -1e-6f*e.magnitude)return;
                flags[index]&=~(1<<edge);flags[first.index]&=~(1<<first.edge);
            }
            for(int i=0;i<faces.Length;i++){
                var f=faces[i];Link(i,0,f.a,f.b,f.c);Link(i,1,f.b,f.c,f.a);Link(i,2,f.c,f.a,f.b);
            }
            return flags;
        }

        internal static string Compile(Mesh mesh,bool convex)
        {
            Require(mesh.vertexCount>=3&&mesh.vertexCount<=MaxVertices,"Use 3 to 131,072 vertices per collider.");
            using var input=MeshUtility.AcquireReadOnlyMeshData(mesh);
            var source=input[0];
            using var positions=new NativeArray<Vector3>(source.vertexCount,Allocator.Temp);
            source.GetVertices(positions);
            var points=positions.ToArray();
            Require(points.All(Valid),"Invalid mesh position.");
            var faces=new List<Face>();
            int number=0;
            for(int part=0;part<source.subMeshCount;part++){
                var section=source.GetSubMesh(part);
                if(section.indexCount==0)continue;
                // MeshCollider uses the triangle view of every submesh.
                // Guides and points contribute no faces or triangle numbers.
                bool quads=section.topology==MeshTopology.Quads;
                if(!quads&&section.topology!=MeshTopology.Triangles)continue;
                int width=quads?4:3;
                Require(section.indexCount%width==0,"Incomplete mesh primitive.");
                Require(section.indexCount/width*(quads?2:1)<=MaxTriangles-number,
                    "Split this collider into fewer than 131,073 triangles per mesh.");
                using var indices=new NativeArray<int>(section.indexCount,Allocator.Temp);
                source.GetIndices(indices,part,true);
                void Add(int a,int b,int c){
                    Require((uint)a<points.Length&&(uint)b<points.Length&&(uint)c<points.Length,"Invalid mesh index.");
                    var face=new Face(a,b,c,number++,points);
                    if(face.normal!=Vector3.zero)faces.Add(face);
                }
                for(int j=0;j<indices.Length;j+=width){
                    Add(indices[j],indices[j+1],indices[j+2]);
                    if(quads)Add(indices[j],indices[j+2],indices[j+3]);
                }
            }
            Require(faces.Count>0,"No usable triangles.");
            if(convex){
                // Use only vertices referenced by the collision mesh. UV seams
                // can split a position into several source vertices.
                var used=new HashSet<int>();
                foreach(var f in faces){used.Add(f.a);used.Add(f.b);used.Add(f.c);}
                points=points.Where((_,i)=>used.Contains(i)).Distinct().ToArray();
                faces=Hull(points);
                var remap=Enumerable.Repeat(-1,points.Length).ToArray();
                var compact=new List<Vector3>();
                // A convex support query can tie on several vertices. Keep
                // source order when compacting so native cooking breaks
                // those ties the same way as the original MeshCollider.
                foreach(var f in faces)remap[f.a]=remap[f.b]=remap[f.c]=0;
                for(int i=0;i<points.Length;i++){
                    if(remap[i]<0)continue;
                    remap[i]=compact.Count;compact.Add(points[i]);
                }
                for(int k=0;k<faces.Count;k++){
                    var f=faces[k];f.a=remap[f.a];f.b=remap[f.b];f.c=remap[f.c];faces[k]=f;
                }
                points=compact.ToArray();
            }
            var cells=new List<Cell>();
            var array=faces.ToArray();
            Partition(cells,array,points,0,array.Length);
            var primary=!convex&&source.HasVertexAttribute(VertexAttribute.TexCoord0);
            var secondary=!convex&&source.HasVertexAttribute(VertexAttribute.TexCoord1);
            int flags=(convex?1:0)|(primary?2:0)|(secondary?4:0)|(points.Length>65535?8:0);
            using var stream=new MemoryStream();
            using var writer=new BinaryWriter(stream);
            void Position(Vector3 p){writer.Write(p.x);writer.Write(p.y);writer.Write(p.z);}
            writer.Write(0x31534d50);writer.Write(flags);writer.Write(points.Length);writer.Write(faces.Count);writer.Write(cells.Count);
            foreach(var point in points)Position(point);
            for(int channel=0;channel<2;channel++){
                if(!(channel==0?primary:secondary))continue;
                using var uv=new NativeArray<Vector2>(source.vertexCount,Allocator.Temp);
                source.GetUVs(channel,uv);
                for(int i=0;i<uv.Length;i++){
                    var p=uv[i];writer.Write(Valid(p.x)?p.x:0);writer.Write(Valid(p.y)?p.y:0);
                }
            }
            foreach(var cell in cells){
                Position(cell.min);Position(cell.max);writer.Write(cell.start);writer.Write(cell.count);
            }
            var edges=convex?null:EdgeFlags(array,points);
            for(int k=0;k<array.Length;k++){
                var f=array[k];
                if((flags&8)!=0){writer.Write(f.a);writer.Write(f.b);writer.Write(f.c);}
                else{writer.Write((ushort)f.a);writer.Write((ushort)f.b);writer.Write((ushort)f.c);}
                if(!convex)writer.Write(f.number|(edges[k]<<20));
            }
            return Convert.ToBase64String(stream.ToArray());
        }

        static int Partition(List<Cell> cells,Face[] f,Vector3[] p,int start,int count)
        {
            int index=cells.Count;cells.Add(default);
            Vector3 lo=p[f[start].a],hi=lo,small=f[start].mid,large=small;
            void Add(int i){lo=Vector3.Min(lo,p[i]);hi=Vector3.Max(hi,p[i]);}
            for(int i=start;i<start+count;i++){
                var face=f[i];Add(face.a);Add(face.b);Add(face.c);
                small=Vector3.Min(small,face.mid);large=Vector3.Max(large,face.mid);
            }
            if(count<=LeafSize)cells[index]=new Cell{min=lo,max=hi,start=start,count=count};
            else{
                var d=large-small;
                int axis=d.x>=d.y&&d.x>=d.z?0:d.y>=d.z?1:2;
                Array.Sort(f,start,count,Comparer<Face>.Create((a,b)=>{
                    int order=a.mid[axis].CompareTo(b.mid[axis]);
                    return order!=0?order:a.number.CompareTo(b.number);
                }));
                int half=count/2;
                Partition(cells,f,p,start,half);
                int right=Partition(cells,f,p,start+half,count-half);
                cells[index]=new Cell{min=lo,max=hi,start=right,count=0};
            }
            return index;
        }

        // Expand a tetrahedron one extreme point at a time. Grouping outside
        // points by face avoids adding interior vertices to a dense hull.
        static List<Face> Hull(Vector3[] p)
        {
            Require(p.Length>=4,"Convex mesh has no volume.");
            var min=p[0];var max=p[0];foreach(var v in p){min=Vector3.Min(v,min);max=Vector3.Max(v,max);}
            float tolerance=Math.Max((max-min).magnitude*2e-6f,1e-8f);
            int Extreme(Func<Vector3,float> score)
            {
                float best=float.NegativeInfinity;int index=0;
                for(int i=0;i<p.Length;i++){float d=score(p[i]);if(d>best){best=d;index=i;}}
                return index;
            }
            int a=Extreme(v=>(v-(min+max)*.5f).sqrMagnitude);
            int b=Extreme(v=>(v-p[a]).sqrMagnitude);
            var ab=(p[b]-p[a]).normalized;
            int c=Extreme(v=>Vector3.Cross(ab,v-p[a]).sqrMagnitude);
            var normal=new Face(a,b,c,-1,p).normal;
            int d=Extreme(v=>Mathf.Abs(Vector3.Dot(v-p[a],normal)));
            Require(Mathf.Abs(Vector3.Dot(p[d]-p[a],normal))>tolerance,"Convex mesh is coplanar.");
            var inside=(p[a]+p[b]+p[c]+p[d])*.25f;
            var faces=new List<Face>();var buckets=new List<List<int>>();
            float Distance(Face f,int i)=>Vector3.Dot(f.normal,p[i]-p[f.a]);
            int serial=0;
            void Add(int x,int y,int z)
            {
                var f=new Face(x,y,z,serial++,p);
                Require(f.normal!=Vector3.zero,"Degenerate convex hull.");
                if(Vector3.Dot(f.normal,inside-p[x])>0)f=new Face(x,z,y,f.number,p);
                faces.Add(f);buckets.Add(new List<int>());
            }
            void Assign(int i,int first)
            {
                float best=tolerance;int index=-1;
                for(int j=first;j<faces.Count;j++){
                    float w=Distance(faces[j],i);if(w>best){index=j;best=w;}
                }
                if(index>=0)buckets[index].Add(i);
            }
            Add(a,b,c);Add(a,b,d);Add(b,c,d);Add(c,a,d);
            for(int i=0;i<p.Length;i++)Assign(i,0);
            var edges=new Dictionary<(int,int),int>();
            void Edge(int x,int y)
            {
                var k=x<y?(x,y):(y,x);
                edges.TryGetValue(k,out int n);edges[k]=n+1;
            }
            for(int step=0;;step++){
                int j=buckets.FindIndex(g=>g.Count!=0);
                if(j<0)break;
                Require(step<1024,"Use a simpler convex collision proxy.");
                int next=buckets[j][0];
                foreach(int i in buckets[j])if(Distance(faces[j],i)>Distance(faces[j],next))next=i;
                edges.Clear();var pending=new List<int>();
                for(int i=faces.Count-1;i>=0;i--){
                    var f=faces[i];if(Distance(f,next)<=tolerance*.1f)continue;
                    Edge(f.a,f.b);Edge(f.b,f.c);Edge(f.c,f.a);
                    pending.AddRange(buckets[i]);buckets.RemoveAt(i);faces.RemoveAt(i);
                }
                int first=faces.Count;
                foreach(var e in edges){
                    Require(e.Value<=2,"Non-manifold convex hull.");
                    if(e.Value==1)Add(e.Key.Item1,e.Key.Item2,next);
                }
                Require(faces.Count>first&&faces.Count<=2048,"Use a simpler convex collision proxy.");
                foreach(int i in pending)if(i!=next)Assign(i,first);
            }
            edges.Clear();
            foreach(var f in faces){Edge(f.a,f.b);Edge(f.b,f.c);Edge(f.c,f.a);}
            Require(edges.Values.All(n=>n==2),"Open convex hull.");
            return faces;
        }
    }
}
