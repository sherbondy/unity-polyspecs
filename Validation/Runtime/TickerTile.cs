using System;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Tilemaps;

public sealed class TickerTile : TileBase
{
    public Sprite[] icons;
    public float speed=1;
    public float offset;
    public TileAnimationFlags flags;
    public override void GetTileData(Vector3Int point,ITilemap context,ref TileData info){
        info.sprite=icons[0]; info.colliderType=Tile.ColliderType.Grid;
        info.color=Color.white;info.transform=Matrix4x4.identity;
    }
    public override bool GetTileAnimationData(Vector3Int point,ITilemap context,ref TileAnimationData info){
        info.animatedSprites=icons;
        info.animationSpeed=speed;
        info.animationStartTime=offset;
        info.flags=flags;
        return true;
    }
}
