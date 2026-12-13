using UnityEngine;
using UnityEngine.Tilemaps;
using System.Collections.Generic;
using C=UnityEngine.CompositeCollider2D;
using Op=UnityEngine.Collider2D.CompositeOperation;

namespace PolySpecs.Checks
{
    public sealed class CompositeProbe : MonoBehaviour
    {
        public Tilemap map;
        public TilemapCollider2D wall;
        public Tile tile;
        public C outline;
        public BoxCollider2D cut;
        public int[] paths,points,counts,rows;
        public int samples,sources;
        public bool linked,manual,deferred,original;
        void Read()
        {
            int row=samples++;
            paths[row]=outline.pathCount;
            points[row]=outline.pointCount;
            counts[row]=outline.shapeCount;
            var temp=new Vector2[64];
            int vertices=0;
            for(int i=0;i<outline.pathCount;i++){
                int n=outline.GetPath(i,temp);
                if(n!=outline.GetPathPointCount(i))vertices=-1000;
                vertices+=n;
            }
            if(vertices!=outline.pointCount)points[row]=-1;
            if(outline.geometryType==C.GeometryType.Outlines)return;
            for(int y=0;y<11;y++){
                int mask=0;
                for(int x=0;x<14;x++){
                    var pos=new Vector3(x*.27f-.236f,y*.319f-.085f,0);
                    if(outline.OverlapPoint(map.transform.TransformPoint(pos)))mask|=1<<x;
                }
                rows[row*11+y]=mask;
            }
        }
        void Start()=>Check();
        public void Check()
        {
            samples=0;
            paths=new int[16];points=new int[16];counts=new int[16];rows=new int[16*11];
            linked=wall.composite==outline&&wall.compositeOperation==Op.Merge;
            original=outline.pathCount==1&&outline.pointCount==4;
            for(int y=0;y<3;y++)for(int x=0;x<3;x++)
                if(x!=1||y!=1)map.SetTile(new Vector3Int(x,y,0),tile);
            deferred=wall.hasTilemapChanges&&outline.pointCount==4;
            wall.ProcessTilemapChanges();
            Read();
            outline.geometryType=C.GeometryType.Polygons;Read();
            outline.generationType=C.GenerationType.Manual;
            map.SetTile(Vector3Int.up,null);
            wall.ProcessTilemapChanges();
            manual=outline.pathCount==2&&!wall.hasTilemapChanges;
            Read();outline.GenerateGeometry();Read();
            outline.generationType=C.GenerationType.Synchronous;
            wall.enabled=false;Read();
            wall.enabled=true;Read();
            map.SetTile(new Vector3Int(1,1,0),tile);
            map.SetTile(Vector3Int.up,tile);
            wall.ProcessTilemapChanges();Read();
            cut.enabled=true;
            cut.compositeOrder=4;cut.compositeOperation=Op.Difference;
            var children=new List<Collider2D>();
            sources=outline.GetCompositedColliders(children);
            Read();
            cut.compositeOperation=Op.Intersect;Read();
            cut.compositeOperation=Op.Flip;Read();
            cut.compositeOrder=-4;cut.compositeOperation=Op.Difference;Read();
            cut.enabled=false;
            map.ClearAllTiles();wall.ProcessTilemapChanges();Read();
            map.SetTile(Vector3Int.zero,tile);
            map.SetTile(new Vector3Int(1,1,0),tile);
            wall.ProcessTilemapChanges();Read();
            wall.extrusionFactor=.04f;wall.ProcessTilemapChanges();Read();
        }
    }
}
