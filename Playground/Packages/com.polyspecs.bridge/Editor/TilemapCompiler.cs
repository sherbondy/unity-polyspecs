using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Tilemaps;
using UnityEngine.SceneManagement;
using UnityEditor.SceneManagement;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        static JArray Cell(Vector3Int p)=>new JArray(p.x,p.y,p.z);
        static JToken TileMatrix(Matrix4x4 m)=>m.isIdentity?JValue.CreateNull():new JArray(Enumerable.Range(0,16).Select(i=>m[i]));
        static JToken TileColor(Color c)=>c==Color.white?JValue.CreateNull():V(c);

        readonly HashSet<Sprite> tileImages=new HashSet<Sprite>();
        int TileImage(Sprite image)
        {
            if(image)tileImages.Add(image);
            return assets.SpriteId(image);
        }

        // Let Unity generate convex pieces once per distinct tile image. The
        // physics silhouette may differ from the mesh, contain holes or use
        // the engine's automatic fallback. Never change the user's tile assets.
        void CaptureCellShapes(bool runtimeSprites)
        {
            if(assets.spriteCache.Count==0)return;
            var scene=EditorSceneManager.NewPreviewScene();
            Tile tile=null;
            try
            {
                var root=new GameObject("PolySpecs collision grid"){hideFlags=HideFlags.HideAndDontSave};
                SceneManager.MoveGameObjectToScene(root,scene);
                root.AddComponent<Grid>();
                var map=new GameObject("Tile probe"){hideFlags=HideFlags.HideAndDontSave};
                SceneManager.MoveGameObjectToScene(map,scene);
                map.transform.SetParent(root.transform,false);
                var cells=map.AddComponent<Tilemap>();
                cells.tileAnchor=Vector3.zero;
                var collider=map.AddComponent<TilemapCollider2D>();
                tile=ScriptableObject.CreateInstance<Tile>();
                tile.hideFlags=HideFlags.HideAndDontSave;
                tile.colliderType=Tile.ColliderType.Sprite;
                var group=new PhysicsShapeGroup2D();
                var vertices=new List<Vector2>();
                foreach(var pair in assets.spriteCache)
                {
                    if(!runtimeSprites&&!tileImages.Contains(pair.Key))continue;
                    cells.ClearAllTiles();
                    tile.sprite=pair.Key;
                    cells.SetTile(Vector3Int.zero,tile);
                    collider.ProcessTilemapChanges();
                    group.Clear();
                    int count=collider.GetShapes(group);
                    if(group.vertexCount>262144)throw new NotSupportedException("Tile sprite exceeds the collider vertex limit.");
                    var pieces=new JArray();
                    for(int i=0;i<count;i++)
                    {
                        group.GetShapeVertices(i,vertices);
                        var xy=new JArray();
                        foreach(var p in vertices){xy.Add(p.x);xy.Add(p.y);}
                        pieces.Add(xy);
                    }
                    assets.sprites[pair.Value]["collision"]=pieces;
                }
            }
            finally
            {
                EditorSceneManager.ClosePreviewScene(scene);
                if(tile)UnityEngine.Object.DestroyImmediate(tile);
            }
        }

        void Tiles()
        {
            data["grid"]=true;data["tiles"]=true;data["values"]=true;
        }
        bool TileAsset(ScriptableObject asset,JObject fields,string path)
        {
            if(asset is not TileBase)return false;
            Tiles();
            if(asset is Tile t){
                fields["sprite"]=TileImage(t.sprite);
                fields["color"]=TileColor(t.color);
                fields["matrix"]=TileMatrix(t.transform);
                fields["flags"]=(int)t.flags;
                fields["collider"]=(int)t.colliderType;
                fields["prefab"]=Reference(t.gameObject,path);
                return true;
            }
            // Tilemap Extras is optional. Serialize the declarative rule
            // records, never the package's authoring callbacks or cache.
            object Field(object obj,string name)=>obj?.GetType().GetField(name,BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance)?.GetValue(obj);
            var type=asset.GetType().FullName;
            if(type=="UnityEngine.Tilemaps.RuleOverrideTile"||type=="UnityEngine.Tilemaps.AdvancedRuleOverrideTile"){
                if(Field(asset,"m_InstanceTile") is not ScriptableObject instance||!instance)
                    throw new NotSupportedException("The override has no resolved RuleTile. Reimport it in Unity before building.");
                return TileAsset(instance,fields,path);
            }
            if(type=="UnityEngine.Tilemaps.AnimatedTile"){
                var frames=Field(asset,"m_AnimatedSprites") as Sprite[]??Array.Empty<Sprite>();
                fields["frames"]=new JArray(frames.Select(TileImage));
                fields["sprite"]=TileImage(frames.FirstOrDefault());
                fields["speed"]=Convert.ToSingle(Field(asset,"m_MinSpeed"));
                fields["collider"]=Convert.ToInt32(Field(asset,"m_TileColliderType"));
                return true;
            }
            if(type!="UnityEngine.RuleTile")return false;
            fields["sprite"]=TileImage(Field(asset,"m_DefaultSprite") as Sprite);
            fields["prefab"]=Reference(Field(asset,"m_DefaultGameObject") as GameObject,path);
            fields["collider"]=Convert.ToInt32(Field(asset,"m_DefaultColliderType"));
            fields["flags"]=(int)TileFlags.LockTransform;
            var rules=new JArray();
            int radius=0;bool approximate=false;
            if(Field(asset,"m_TilingRules") is not IEnumerable source)
                throw new NotSupportedException("Unknown RuleTile layout in the installed 2D Tilemap Extras package.");
            foreach(var rule in source){
                var offsets=(IList)Field(rule,"m_NeighborPositions");
                var expected=(IList)Field(rule,"m_Neighbors");
                var check=new JArray();
                for(int i=0;i<Math.Min(offsets.Count,expected.Count);i++){
                    var value=(int)expected[i];
                    if(value==0)continue;
                    if(value!=1&&value!=2)throw new NotSupportedException("Custom RuleTile neighbor predicates need a tile adapter.");
                    var offset=(Vector3Int)offsets[i];
                    if(offset.z!=0)throw new NotSupportedException("Use planar RuleTile neighborhoods.");
                    radius=Math.Max(radius,Math.Max(Math.Abs(offset.x),Math.Abs(offset.y)));
                    check.Add(offset.x);check.Add(offset.y);check.Add(value);
                }
                var sprites=Field(rule,"m_Sprites") as Sprite[]??Array.Empty<Sprite>();
                string output=Field(rule,"m_Output").ToString();
                if(output=="Random")approximate=true;
                var item=new JObject{{"test",check},{"mode",Field(rule,"m_RuleTransform").ToString()},
                    {"sprite",TileImage(sprites.FirstOrDefault())},
                    {"collider",Convert.ToInt32(Field(rule,"m_ColliderType"))},
                    {"prefab",Reference(Field(rule,"m_GameObject") as GameObject,path)}};
                if(output=="Animation"||output=="Random"){
                    item[output=="Random"?"variants":"frames"]=new JArray(sprites.Select(TileImage));
                    item["speed"]=Convert.ToSingle(Field(rule,"m_MinAnimationSpeed"));
                }
                rules.Add(item);
            }
            if(radius>8)throw new NotSupportedException("RuleTile neighborhoods are limited to eight cells in each direction.");
            if(approximate)report.Warn("PS148",path,"Random RuleTile variants use stable cell hashes for changed cells. Initial art uses Unity's resolved choice.");
            fields["rules"]=rules;fields["radius"]=radius;
            return true;
        }

        void CaptureTiles(JObject n,Tilemap t,TilemapRenderer renderer,string path)
        {
            Tiles();
            var bounds=t.cellBounds;
            if((long)bounds.size.x*bounds.size.y*bounds.size.z>2097152)
                throw new NotSupportedException("Compress Tilemap bounds to 2,097,152 cells or less before export.");
            var palette=new JArray();
            var runs=new JArray();
            var ids=new Dictionary<(TileBase,Sprite,Matrix4x4,Color,TileFlags,Tile.ColliderType,GameObject),int>();
            int cells=0;
            JArray run=null;
            foreach(var p in bounds.allPositionsWithin){
                var tile=t.GetTile(p);
                if(!tile)continue;
                if(++cells>262144)throw new NotSupportedException("Split Tilemaps larger than 262,144 occupied cells.");
                var image=t.GetSprite(p);var matrix=t.GetTransformMatrix(p);var color=t.GetColor(p);
                var flags=t.GetTileFlags(p);var collider=t.GetColliderType(p);
                var prefab=Standalone?t.GetObjectToInstantiate(p):null;
                var key=(tile,image,matrix,color,flags,collider,prefab);
                if(!ids.TryGetValue(key,out var id)){
                    id=palette.Count;ids.Add(key,id);
                    var entry=new JObject{{"asset",Standalone?Reference(tile,path):JValue.CreateNull()},
                        {"sprite",TileImage(image)},{"flags",(int)flags},{"collider",(int)collider}};
                    if(!matrix.isIdentity)entry["matrix"]=TileMatrix(matrix);
                    if(color!=Color.white)entry["color"]=V(color);
                    if(prefab)entry["prefab"]=Reference(prefab,path);
                    palette.Add(entry);
                }
                if(run!=null&&(int)run[4]==id&&(int)run[2]==p.z&&(int)run[1]==p.y&&(int)run[0]+(int)run[3]==p.x)
                    run[3]=(int)run[3]+1;
                else{run=new JArray(p.x,p.y,p.z,1,id);runs.Add(run);}
            }
            if(renderer){
                n["kind"]="Tilemaps.TilemapRenderer";
                n["bounds"]=new JObject{{"center",V(renderer.localBounds.center)},{"size",V(renderer.localBounds.size)}};
            }
            n["tiles"]=new JObject{{"origin",Cell(t.origin)},{"size",Cell(t.size)},{"anchor",V(t.tileAnchor)},
                {"color",V(t.color)},{"palette",palette},{"runs",runs},{"cells",cells},{"enabled",t.enabled},
                {"frameRate",t.animationFrameRate},{"orientation",TileMatrix(t.orientationMatrix)},
                {"sort",renderer?(int)renderer.sortOrder:0}};
            if(!Standalone)report.Warn("PS149",path,"Tilemap art uses the current frame. Standalone builds also include tile assets, prefabs and rule updates.");
        }
    }
}
