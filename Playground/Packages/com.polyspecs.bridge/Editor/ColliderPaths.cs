using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Tilemaps;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<Rigidbody2D,Dictionary<Collider2D,int>> attachmentOrder=
            new Dictionary<Rigidbody2D,Dictionary<Collider2D,int>>();

        // A background scene is deserialized into a temporary physics
        // world. Its contact list can be registered in a different order on
        // each open. Keep the membership Unity reports (including composite
        // contributors) and assign a reproducible hierarchy/component rank.
        internal static Dictionary<Collider2D,int> PreviewAttachments(Rigidbody2D body,List<Collider2D> attached)
        {
            var members=new HashSet<Collider2D>(attached);
            var result=new Dictionary<Collider2D,int>();
            foreach(var shape in body.GetComponentsInChildren<Collider2D>(true))
                if(members.Remove(shape))result.Add(shape,result.Count);
            if(members.Count!=0)throw new InvalidOperationException("Attached 2D collider outside the body hierarchy.");
            return result;
        }

        int Attachment2D(Collider2D c)
        {
            var body=c.attachedRigidbody;
            if(!attachmentOrder.TryGetValue(body,out var order))
            {
                var colliders=new List<Collider2D>();
                body.GetAttachedColliders(colliders);
                if(previewScenes.Contains(body.gameObject.scene))order=PreviewAttachments(body,colliders);
                else{
                    order=new Dictionary<Collider2D,int>();
                    for(int i=0;i<colliders.Count;i++)order[colliders[i]]=i;
                }
                attachmentOrder.Add(body,order);
            }
            return order.TryGetValue(c,out int rank)?rank:-1;
        }

        static bool SupportedShape(Collider2D c)=>c is BoxCollider2D||c is CircleCollider2D||c is CapsuleCollider2D||
            c is CustomCollider2D||c is PolygonCollider2D||c is EdgeCollider2D||c is CompositeCollider2D||c is TilemapCollider2D;

        readonly List<(Collider2D collider,JObject shape,string path)> meshSources2D=
            new List<(Collider2D,JObject,string)>();

        // CreateMesh can preserve nearly coincident vertices that disappear
        // from an analytic outline. Copy Unity's own two triangulations in
        // rigidbody-local coordinates. Rotation and position stay dynamic.
        internal static string CaptureColliderMesh(Collider2D source,bool delaunay)
        {
            Mesh mesh=null;
            try{
                mesh=source.CreateMesh(false,false,delaunay);
                if(!mesh||mesh.vertexCount==0)return null;
                if(mesh.vertexCount>262144||mesh.subMeshCount!=1||mesh.GetTopology(0)!=MeshTopology.Triangles)
                    throw new NotSupportedException("Unexpected collider mesh layout.");
                var vertices=mesh.vertices;
                var triangles=mesh.triangles;
                if(triangles.Length==0)return null;
                using var stream=new System.IO.MemoryStream();
                using var buffer=new System.IO.BinaryWriter(stream);
                buffer.Write(vertices.Length);
                buffer.Write(triangles.Length);
                foreach(var v in vertices){
                    if(!float.IsFinite(v.x)||!float.IsFinite(v.y)||v.z!=0)
                        throw new NotSupportedException("Invalid planar vertex.");
                    buffer.Write(v.x);
                    buffer.Write(v.y);
                }
                foreach(int index in triangles){
                    if((uint)index>=(uint)vertices.Length)throw new NotSupportedException("Invalid collider index.");
                    if(vertices.Length>65535)buffer.Write(index);
                    else buffer.Write((ushort)index);
                }
                return Convert.ToBase64String(stream.ToArray());
            }finally{
                if(mesh)UnityEngine.Object.DestroyImmediate(mesh);
            }
        }

        void CaptureColliderMeshes2D()
        {
            data["colliderMeshes"]=true;
            var payloads=new JArray();
            var ids=new Dictionary<string,int>(StringComparer.Ordinal);
            int Store(string payload){
                if(string.IsNullOrEmpty(payload))return -1;
                if(!ids.TryGetValue(payload,out int index)){
                    index=payloads.Count;
                    ids[payload]=index;
                    payloads.Add(payload);
                }
                return index;
            }
            var group=new PhysicsShapeGroup2D();
            var points=new List<Vector2>();
            foreach(var (collider,shape,path) in meshSources2D){
                if(!collider||UnityEditor.EditorUtility.IsPersistent(collider)||!collider.isActiveAndEnabled||
                    shape["merged"]!=null)continue;
                try{
                    int count=ReadColliderShapes(collider,group);
                    if(count==0)continue;
                    var records=new JArray();
                    for(int i=0;i<count;i++){
                        var item=group.GetShape(i);
                        var xy=new JArray();
                        points.Clear();
                        group.GetShapeVertices(i,points);
                        foreach(var pt in points){xy.Add(pt.x);xy.Add(pt.y);}
                        records.Add(new JArray((int)item.shapeType,item.radius,xy));
                    }
                    string ordinary=CaptureColliderMesh(collider,false),improved=CaptureColliderMesh(collider,true);
                    if(ordinary!=null||improved!=null)
                        shape["triangulation"]=new JObject{{"records",records},{"plain",Store(ordinary)},{"delaunay",Store(improved)}};
                }catch(Exception error)when(error is UnityException||error is NotSupportedException||error is ArgumentException){
                    report.Warn("PS464",path,"Collider2D.CreateMesh uses runtime triangulation. "+error.Message);
                }
            }
            if(payloads.Count!=0)data["colliderTriangles"]=payloads;
        }

        // Empty composite and tilemap colliders can be populated later.
        // Unity 6000.2 can log an invalid range for GetShapes on an empty group.
        internal static int ReadColliderShapes(Collider2D collider,PhysicsShapeGroup2D group)
        {
            group.Clear();
            return collider.shapeCount>0?collider.GetShapes(group):0;
        }

        // An asset or inactive collider often has paths but no live fixtures.
        // Ask Unity to decompose all contours together, including holes. Only
        // copy geometry. Instantiating the prefab could run user editor code.
        internal static int PreviewPolygon(PolygonCollider2D source,PhysicsShapeGroup2D group,
            out Matrix4x4 worldToLocal)
        {
            group.Clear();
            worldToLocal=Matrix4x4.identity;
            if(source.pathCount==0||source.GetTotalPointCount()<3)return 0;
            var scale=source.transform.lossyScale;
            if(!float.IsFinite(scale.x)||!float.IsFinite(scale.y)||
               Mathf.Abs(scale.x)<1e-6f||Mathf.Abs(scale.y)<1e-6f)return 0;
            var preview=EditorSceneManager.NewPreviewScene();
            GameObject root=null;
            try
            {
                root=new GameObject("PolySpecs polygon geometry"){hideFlags=HideFlags.HideAndDontSave};
                SceneManager.MoveGameObjectToScene(root,preview);
                root.SetActive(false);
                root.transform.localScale=new Vector3(scale.x,scale.y,1);
                root.AddComponent<Rigidbody2D>().bodyType=RigidbodyType2D.Static;
                var copy=root.AddComponent<PolygonCollider2D>();
                copy.useDelaunayMesh=source.useDelaunayMesh;
                copy.offset=source.offset;
                copy.pathCount=source.pathCount;
                for(int i=0;i<copy.pathCount;i++)copy.SetPath(i,source.GetPath(i));
                root.SetActive(true);
                worldToLocal=copy.transform.worldToLocalMatrix;
                return ReadColliderShapes(copy,group);
            }
            finally
            {
                if(root&&root.scene!=preview)UnityEngine.Object.DestroyImmediate(root);
                if(preview.IsValid())EditorSceneManager.ClosePreviewScene(preview);
            }
        }

        // GetShapes supplies the actual convex decomposition and outline
        // chains used by Unity. Preserve the independent authored paths for
        // GetPath and camera boundaries. Keep one collider identity for all
        // pieces so crossing an internal edge never emits a second enter.
        void CapturePaths(JObject output,Collider2D c,string path)
        {
            data["polygons"]=true;
            var paths=new JArray();
            JArray Pack(IEnumerable<Vector2> points)
            {
                var result=new JArray();
                foreach(var p in points){
                    if(!float.IsFinite(p.x)||!float.IsFinite(p.y))throw new InvalidOperationException("Non-finite collider path.");
                    result.Add(p.x);result.Add(p.y);
                }
                return result;
            }
            if(c is CustomCollider2D custom){
                // GetCustomShapes keeps the local geometry even on disabled
                // components. GetShapes has already applied the transform.
                var groupLocal=new PhysicsShapeGroup2D();
                int shapes=custom.GetCustomShapes(groupLocal);
                if(groupLocal.vertexCount>262144){
                    report.Error("PS129",path,"Split this CustomCollider2D into fewer than 262,144 vertices per component.");
                    return;
                }
                var records=new JArray();
                var pointsLocal=new List<Vector2>();
                for(int i=0;i<shapes;i++){
                    var shape=groupLocal.GetShape(i);
                    groupLocal.GetShapeVertices(i,pointsLocal);
                    var record=new JObject{{"type",(int)shape.shapeType},{"r",shape.radius},{"p",Pack(pointsLocal)}};
                    if(shape.useAdjacentStart)record["start"]=V(shape.adjacentStart);
                    if(shape.useAdjacentEnd)record["end"]=V(shape.adjacentEnd);
                    records.Add(record);
                }
                output["paths"]=paths;
                output["custom"]=records;
                if(shapes==0)output["empty"]=true;
                return;
            }
            if(c is PolygonCollider2D polygon){
                output["useDelaunayMesh"]=polygon.useDelaunayMesh;
                for(int i=0;i<polygon.pathCount;i++)paths.Add(Pack(polygon.GetPath(i)));
            }
            if(c is EdgeCollider2D edge){
                paths.Add(Pack(edge.points));
                output["lines"]=true;
                if(edge.edgeRadius>0)output["edge"]=edge.edgeRadius;
                if(edge.useAdjacentStartPoint)output["useStart"]=true;
                if(edge.useAdjacentEndPoint)output["useEnd"]=true;
                // A script can enable the stored point after export.
                if(edge.useAdjacentStartPoint||!edge.adjacentStartPoint.Equals(Vector2.zero))
                    output["start"]=V(edge.adjacentStartPoint);
                if(edge.useAdjacentEndPoint||!edge.adjacentEndPoint.Equals(Vector2.zero))
                    output["end"]=V(edge.adjacentEndPoint);
            }
            if(c is CompositeCollider2D composite){
                if(Standalone){
                    // Composite paths are already expressed in the scaled
                    // Rigidbody2D frame and include the composite offset.
                    output["bodyPaths"]=true;
                    output["generationType"]=(int)composite.generationType;
                    output["offsetDistance"]=composite.offsetDistance;
                    output["vertexDistance"]=composite.vertexDistance;
                    output["useDelaunayMesh"]=composite.useDelaunayMesh;
                    var sources=new List<Collider2D>();
                    composite.GetCompositedColliders(sources);
                    if(sources.Any(x=>!(x is PolygonCollider2D||x is BoxCollider2D||x is CircleCollider2D||
                        x is CapsuleCollider2D||x is TilemapCollider2D)||Id(x.transform)==0)){
                        output["fixedComposite"]=true;
                        report.Warn("PS127",path,"Composite keeps the baked paths. Use box, circle, capsule, polygon or tilemap sources inside the exported hierarchy for runtime regeneration.");
                    }
                    data["composites"]=true;
                }
                for(int i=0;i<composite.pathCount;i++){
                    var points=new Vector2[composite.GetPathPointCount(i)];
                    composite.GetPath(i,points);
                    paths.Add(Pack(points));
                }
                if(composite.geometryType==CompositeCollider2D.GeometryType.Outlines){
                    output["lines"]=true;output["closed"]=true;
                    if(composite.edgeRadius>0)output["edge"]=composite.edgeRadius;
                }
            }
            output["paths"]=paths;
            if(c is TilemapCollider2D map)
            {
                output["maximumTileChangeCount"]=map.maximumTileChangeCount;
                output["extrusionFactor"]=map.extrusionFactor;
                if(map.useDelaunayMesh){output["useDelaunayMesh"]=true;needsAlternateCells=true;}
                if(Standalone)
                {
                    data["tileCollision"]=true;
                    output["tileChanges"]=true;
                }
            }
            if(c.compositeOperation!=Collider2D.CompositeOperation.None&&c.composite)return;
            var group=new PhysicsShapeGroup2D();
            int count=ReadColliderShapes(c,group);
            var inverse=c.transform.worldToLocalMatrix;
            if(count==0&&c is PolygonCollider2D offline&&
                (!c.gameObject.scene.IsValid()||!c.enabled||!c.gameObject.activeInHierarchy||
                 c.attachedRigidbody&&!c.attachedRigidbody.simulated)){
                count=PreviewPolygon(offline,group,out inverse);
                if(count==0&&offline.GetTotalPointCount()>=3)
                    report.Warn("PS128",path,"Unity could not bake the inactive polygon. Only simple runtime contours are supported.");
            }
            if(count==0){
                if(paths.Count==0){
                    output["empty"]=true;
                    if(output["tileChanges"]!=null)output["rebuild"]=true;
                    else if(output["bodyPaths"]!=null)output["empty"]=true;
                    else report.Warn("PS128",path,"No baked 2D collision paths. Enable the collider and generate its geometry before export.");
                }
                return;
            }
            if(group.vertexCount>262144){
                report.Error("PS129",path,"Split this 2D collider into fewer than 262,144 path vertices per component.");
                return;
            }
            var transform=inverse*group.localToWorldMatrix;
            if(output["bodyPaths"]!=null)
                transform=Matrix4x4.TRS(c.transform.position,c.transform.rotation,Vector3.one).inverse*group.localToWorldMatrix;
            var vertices=new List<Vector2>();
            var pieces=new JArray();
            var offset=output["bodyPaths"]!=null?Vector2.zero:c.offset;
            for(int i=0;i<count;i++){
                var part=group.GetShape(i);
                if(part.shapeType!=PhysicsShapeType2D.Polygon&&part.shapeType!=PhysicsShapeType2D.Edges){
                    report.Warn("PS128",path,"2D shape "+part.shapeType+" has no polygon representation.");
                    continue;
                }
                group.GetShapeVertices(i,vertices);
                pieces.Add(Pack(vertices.Select(point=>output["tileChanges"]!=null?
                    (Vector2)transform.MultiplyPoint3x4(point-offset):
                    (Vector2)transform.MultiplyPoint3x4(point)-offset)));
                if(part.shapeType==PhysicsShapeType2D.Edges)output["lines"]=true;
            }
            output["pieces"]=pieces;
        }
    }
}
