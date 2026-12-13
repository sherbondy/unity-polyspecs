using UnityEngine;
using UnityEngine.Tilemaps;

namespace PolySpecs.Checks
{
    public sealed class TileProbe : MonoBehaviour
    {
        public Tilemap map;
        public Tile alternate;
        public int picked, before, after, changed, block, distinct, lookups, lockRed, unlockedRed;
        public Vector3 center;
        public Vector3Int lower, extent;
        public void Check(){
            var origin=new Vector3Int(-1,-1,0);
            var target=new Vector3Int(1,1,0);
            var tile=map.GetTile<Tile>(origin);
            before=map.GetUsedTilesCount();
            picked=tile?1:0;
            map.SetTile(target,alternate);
            map.SetTile(origin,null);
            after=map.GetUsedTilesCount();
            center=map.GetCellCenterWorld(target);
            if(!map.HasTile(origin)&&map.GetTile(target)==alternate)changed++;
            var bounds=new BoundsInt(-2,-2,0,4,4,1);
            var tiles=map.GetTilesBlock(bounds);
            for(int i=0;i<tiles.Length;i++)if(tiles[i])block++;
            var cells=new[]{new Vector3Int(3,0,0),new Vector3Int(3,1,0)};
            map.SetTiles(cells,new TileBase[]{tile,alternate});
            map.CompressBounds();
            lower=map.cellBounds.min;extent=map.size;
            if(map.GetSprite(target)==alternate.sprite)lookups++;
            if(map.layoutGrid.WorldToCell(center)==target)lookups++;
            if(map.GetTile<Tile>(cells[1])==alternate)lookups++;
            var unique=new TileBase[10];
            distinct=map.GetUsedTilesNonAlloc(unique);
            map.AddTileFlags(target,TileFlags.LockColor);
            map.SetColor(target,Color.cyan);
            lockRed=Mathf.RoundToInt(map.GetColor(target).r*100);
            map.RemoveTileFlags(target,TileFlags.LockColor);
            map.SetColor(target,Color.cyan);
            unlockedRed=Mathf.RoundToInt(map.GetColor(target).r*100);
        }
        void OnLensTap(Vector2 at){
            var camera=Camera.main;
            var ray=camera.ViewportPointToRay(at);
            var hit=ray.GetPoint(-ray.origin.z/ray.direction.z);
            if(Mathf.Abs(at.x-.75f)<.0001f&&Mathf.Abs(at.y-.375f)<.0001f&&
                map.WorldToCell(hit)==new Vector3Int(2,-1,0))
                Debug.Log("Tile viewport PASS");
            else Debug.LogError("Unexpected tile coordinate");
        }
        void Start(){Check();}
    }
}
