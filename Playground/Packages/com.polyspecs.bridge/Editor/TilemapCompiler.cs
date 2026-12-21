using System;
using System.Collections.Generic;
using System.Linq;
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
        bool needsAlternateCells;
        void CaptureCellShapes(bool runtimeSprites,bool dual)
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
                    JArray Capture(bool delaunay)
                    {
                        collider.useDelaunayMesh=delaunay;
                        collider.ProcessTilemapChanges();
                        int count=ReadColliderShapes(collider,group);
                        if(group.vertexCount>262144)throw new NotSupportedException("Tile sprite exceeds the collider vertex limit.");
                        var pieces=new JArray();
                        for(int i=0;i<count;i++)
                        {
                            group.GetShapeVertices(i,vertices);
                            var xy=new JArray();
                            foreach(var p in vertices){xy.Add(p.x);xy.Add(p.y);}
                            pieces.Add(xy);
                        }
                        return pieces;
                    }
                    var image=assets.sprites[pair.Value];
                    var plain=Capture(false);
                    image["collision"]=plain;
                    if(dual){
                        var extra=Capture(true);
                        if(!JToken.DeepEquals(extra,plain))image["collisionDelaunay"]=extra;
                    }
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
            if(asset.GetType()==typeof(Tile)&&asset is Tile t){
                fields["sprite"]=TileImage(t.sprite);
                fields["color"]=TileColor(t.color);
                fields["matrix"]=TileMatrix(t.transform);
                fields["flags"]=(int)t.flags;
                fields["collider"]=(int)t.colliderType;
                fields["prefab"]=Reference(t.gameObject,path);
                return true;
            }
            // A custom tile is a normal ScriptableObject. Let the package's
            // player code select neighbours, shapes, transforms and animation.
            scripts.IncludeTileHierarchy(asset.GetType());
            return false;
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
                SortingCatalog();
                n["kind"]="Tilemaps.TilemapRenderer";
                if(renderer.maskInteraction!=SpriteMaskInteraction.None){
                    data["spriteMasks"]=true;
                    n["maskInteraction"]=(int)renderer.maskInteraction;
                }
                n["tileRenderer"]=new JObject{
                    {"chunkSize",Cell(renderer.chunkSize)},{"chunkCullingBounds",V(renderer.chunkCullingBounds)},
                    {"maxChunkCount",renderer.maxChunkCount},{"maxFrameAge",renderer.maxFrameAge},
                    {"mode",(int)renderer.mode},{"detectChunkCullingBounds",(int)renderer.detectChunkCullingBounds},
                    {"maskInteraction",(int)renderer.maskInteraction},{"shaderUserValue",renderer.GetShaderUserValue()}
                };
                n["bounds"]=new JObject{{"center",V(renderer.localBounds.center)},{"size",V(renderer.localBounds.size)}};
            }
            n["tiles"]=new JObject{{"origin",Cell(t.origin)},{"size",Cell(t.size)},{"anchor",V(t.tileAnchor)},
                {"color",V(t.color)},{"palette",palette},{"runs",runs},{"cells",cells},{"enabled",t.enabled},
                {"frameRate",t.animationFrameRate},{"orientation",TileMatrix(t.orientationMatrix)},{"orientationMode",(int)t.orientation},
                {"sort",renderer?(int)renderer.sortOrder:0}};
            if(!Standalone)report.Warn("PS149",path,"Tilemap art uses the current frame. Standalone builds also include tile assets, prefabs and rule updates.");
        }
    }
}
