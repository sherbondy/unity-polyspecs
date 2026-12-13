using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Tilemaps;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        static bool SupportedShape(Collider2D c)=>c is BoxCollider2D||c is CircleCollider2D||c is CapsuleCollider2D||
            c is PolygonCollider2D||c is EdgeCollider2D||c is CompositeCollider2D||c is TilemapCollider2D;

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
            if(c is PolygonCollider2D polygon)
                for(int i=0;i<polygon.pathCount;i++)paths.Add(Pack(polygon.GetPath(i)));
            if(c is EdgeCollider2D edge){
                paths.Add(Pack(edge.points));
                output["lines"]=true;
                if(edge.edgeRadius>0)output["edge"]=edge.edgeRadius;
            }
            if(c is CompositeCollider2D composite){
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
                if(c.compositeOperation!=Collider2D.CompositeOperation.None&&c.composite)
                    report.Warn("PS127",path,"Composite tile collision keeps Unity's exported union or outlines after cell edits. Use a separate TilemapCollider2D for editable terrain.");
                else if(Standalone)
                {
                    data["tileCollision"]=true;
                    output["tileChanges"]=true;
                }
            }
            if(c.compositeOperation!=Collider2D.CompositeOperation.None&&c.composite)return;
            var group=new PhysicsShapeGroup2D();
            int count=c.GetShapes(group);
            if(count==0){
                if(paths.Count==0){
                    output["empty"]=true;
                    if(output["tileChanges"]!=null)output["rebuild"]=true;
                    else report.Warn("PS128",path,"No baked 2D collision paths. Enable the collider and generate its geometry before export.");
                }
                return;
            }
            if(group.vertexCount>262144){
                report.Error("PS129",path,"Split this 2D collider into fewer than 262,144 path vertices per component.");
                return;
            }
            var transform=c.transform.worldToLocalMatrix*group.localToWorldMatrix;
            var vertices=new List<Vector2>();
            var pieces=new JArray();
            var offset=c.offset;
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
