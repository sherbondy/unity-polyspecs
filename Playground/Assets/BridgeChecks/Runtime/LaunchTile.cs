using UnityEngine;
using UnityEngine.Tilemaps;

namespace PolySpecs.Checks
{
    public sealed class LaunchTile : TileBase
    {
        public Sprite editorIcon;
        public override void GetTileData(Vector3Int point,ITilemap map,ref TileData cell)
        {
            cell.sprite=Application.isPlaying?null:editorIcon;
            cell.color=Color.green;
            cell.flags=TileFlags.LockColor;
        }
        public override bool StartUp(Vector3Int point,ITilemap map,GameObject host)
        {
            if(!Application.isPlaying)return false;
            var probe=map.GetComponent<LaunchProbe>();
            probe.count++;
            probe.total+=point.x;
            return base.StartUp(point,map,host);
        }
    }
}
