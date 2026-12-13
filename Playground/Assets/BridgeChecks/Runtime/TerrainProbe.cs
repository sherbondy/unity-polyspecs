using UnityEngine;
using UnityEngine.Tilemaps;

namespace PolySpecs.Checks
{
    public sealed class TerrainProbe : MonoBehaviour
    {
        public Tilemap[] boards;
        public Tile floor, slope;
        public int[] rows;
        public int staged, rebuilt, cleared, deferred, resumed, complete;

        void Start()=>Check();
        public void Check()
        {
            rows=new int[boards.Length*14];
            int row=0;
            foreach(var map in boards)
            {
                var wall=map.GetComponent<TilemapCollider2D>();
                var cell=new Vector3Int(-1,0,0);
                wall.maximumTileChangeCount=12;
                map.SetTile(cell,slope);
                map.SetTile(new Vector3Int(0,1,0),floor);
                map.SetTransformMatrix(cell,Matrix4x4.TRS(new Vector3(.12f,.085f,0),
                    Quaternion.Euler(0,0,35),new Vector3(-.82f,1.1f,1)));
                if(wall.hasTilemapChanges&&wall.shapeCount==1)staged++;
                wall.ProcessTilemapChanges();
                if(!wall.hasTilemapChanges&&wall.maximumTileChangeCount==12&&wall.shapeCount>=3)rebuilt++;
                for(int y=0;y<14;y++)
                {
                    int mask=0;
                    for(int x=0;x<20;x++)
                    {
                        var q=map.transform.TransformPoint(new Vector3(x*.159f-1.356f,y*.163f-.625f,0));
                        if(wall.OverlapPoint(q))mask|=1<<x;
                    }
                    rows[row++]=mask;
                }
                map.SetColliderType(Vector3Int.zero,Tile.ColliderType.None);
                map.SetTile(new Vector3Int(0,1,0),null);
                map.SetTile(cell,null);
                wall.ProcessTilemapChanges();
                if(wall.shapeCount==0)cleared++;
                wall.enabled=false;
                map.SetTile(Vector3Int.zero,slope);
                wall.ProcessTilemapChanges();
                if(wall.hasTilemapChanges&&wall.shapeCount==0)deferred++;
                wall.enabled=true;
                if(!wall.hasTilemapChanges&&wall.shapeCount>0)resumed++;
                map.ClearAllTiles();
                map.SetTile(Vector3Int.right,floor);
            }
        }
        void Update()
        {
            if(complete>0)return;
            foreach(var map in boards)
            {
                var wall=map.GetComponent<TilemapCollider2D>();
                if(!wall.hasTilemapChanges&&wall.shapeCount==1)complete++;
            }
        }
    }
}
