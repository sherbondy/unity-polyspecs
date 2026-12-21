using System;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Tilemaps;

public sealed class BoardTrial : MonoBehaviour
{
    public Tilemap map;
    public TilemapRenderer target;
    public Tile a,b,c;
    public TickerTile ticker;
    public int count,phase,checks;
    public float[] samples=new float[16000];
    public int[] phaseChecks=new int[80],phaseValues=new int[80];
    public bool complete;
    [NonSerialized] public string failure;
    readonly Vector3Int zero=Vector3Int.zero;
    int events,syncs,loops,eventPositions,syncPositions,loopPositions;
    void Expect(bool ok){
        if(!ok)throw new Exception("tile check "+checks+" in "+phase);
        checks++;
    }
    void Read(float x){samples[count++]=x;}
    void Read(Vector3Int p){Read(p.x);Read(p.y);Read(p.z);}
    void Read(Vector3 p){Read(p.x);Read(p.y);Read(p.z);}
    void Read(TileBase t){Read(!t?0:t==a?1:t==b?2:t==c?3:t==ticker?4:5);}
    void Read(Sprite t){Read(!t?0:t==a.sprite?1:t==b.sprite?2:t==c.sprite?3:4);}
    void Read(Color color){Read(color.r);Read(color.g);Read(color.b);Read(color.a);}
    void Props(Vector3Int p){
        Read(map.GetTile(p));
        Read(map.GetSprite(p));
        Read((int)map.GetTileFlags(p));
        Read((int)map.GetColliderType(p));
        Read(map.GetColor(p));
        var m=map.GetTransformMatrix(p);
        Read(m.m00);Read(m.m11);Read(m.m03);
    }
    void Status(){
        Read(map.origin);Read(map.size);
        Read(events);Read(eventPositions);Read(syncs);Read(syncPositions);Read(loops);Read(loopPositions);
        events=eventPositions=syncs=syncPositions=loops=loopPositions=0;
    }
    void Scan(){
        Status();
        int used=0;
        for(int z=-3;z<=4;z++)for(int y=-6;y<=5;y++)for(int x=-6;x<=6;x++){
            var p=new Vector3Int(x,y,z);
            if(!map.HasTile(p))continue;
            Read(p);Read(map.GetTile(p));used++;
        }
        Read(used);
    }
    void OnTouch(Tilemap m,NativeArray<Vector3Int> points){if(m==map){events++;eventPositions+=points.Length;}}
    void OnTiles(Tilemap m,Tilemap.SyncTile[] tiles){
        if(m!=map)return;
        syncs++;syncPositions+=tiles.Length;
        foreach(var item in tiles){
            Expect(item.tile==map.GetTile(item.position));
            if(item.tile!=null)Expect(item.tileData.sprite==map.GetSprite(item.position));
        }
    }
    void OnLoop(Tilemap m,NativeArray<Vector3Int> points){
        if(m==map){loops++;loopPositions+=points.Length;}
    }
    void Begin(){
        Time.captureFramerate=30;
        Tilemap.tilemapTileChanged+=OnTiles;
        Tilemap.tilemapPositionsChanged+=OnTouch;
        Tilemap.loopEndedForTileAnimation+=OnLoop;
        Expect(map&&target&&a&&b&&c&&ticker);
        Read(map.origin);Read(map.size);Read(map.tileAnchor);Read(map.animationFrameRate);
        Read(target.chunkSize);Read(target.chunkCullingBounds);Read((int)target.sortOrder);
        Read(target.maxChunkCount);Read(target.maxFrameAge);Read((int)target.mode);
        Read((int)target.detectChunkCullingBounds);Read((int)target.maskInteraction);
        target.SetShaderUserValue(127);Read(target.GetShaderUserValue());
        Props(zero);
    }
    void OnDestroy(){
        Tilemap.tilemapTileChanged-=OnTiles;
        Tilemap.tilemapPositionsChanged-=OnTouch;
        Tilemap.loopEndedForTileAnimation-=OnLoop;
    }
    void Populate(){
        map.ClearAllTiles();
        map.SetTiles(new[]{
            new Vector3Int(-2,-1,0),new Vector3Int(2,-1,0),new Vector3Int(-1,0,0),zero,
            new Vector3Int(1,0,0),new Vector3Int(0,1,0),new Vector3Int(-2,0,1),new Vector3Int(2,2,1)},
            new TileBase[]{a,b,c,a,b,c,b,a});
        map.SetColor(zero,new Color(.125f,.25f,.5f,.75f));
        map.SetTransformMatrix(zero,Matrix4x4.TRS(new Vector3(.25f,0,0),Quaternion.identity,new Vector3(1,2,1)));
    }
    void Range(Vector3Int first,Vector3Int last,int length=12){
        var p=new Vector3Int[length];var t=new TileBase[length];
        for(int i=0;i<length;i++){p[i]=new Vector3Int(123,124,125);t[i]=ticker;}
        Read(map.GetTilesRangeCount(first,last));
        Read(map.GetTilesRangeNonAlloc(first,last,p,t));
        for(int i=0;i<length;i++){Read(p[i]);Read(t[i]);}
    }
    void Ranges(){
        Range(zero,zero,1);Range(new Vector3Int(-1,-1,0),new Vector3Int(1,1,0));
        Range(new Vector3Int(1,1,0),new Vector3Int(-1,-1,0));
        Range(new Vector3Int(1,-1,0),new Vector3Int(-1,1,0));
        Range(new Vector3Int(0,-4,-2),new Vector3Int(0,3,2),2);
        Range(new Vector3Int(-1,0,0),new Vector3Int(-2,1,1));
        Range(new Vector3Int(-3,-2,0),new Vector3Int(4,3,1));
    }
    void Capture(BoundsInt region,bool bounded){
        int n=map.GetTiles(region,out var positions,out var tiles,Allocator.Temp,bounded);
        using(positions)using(tiles){
            Read(n);Read(positions.Length);Read(tiles.Length);
            for(int i=0;i<n;i++){Read(positions[i]);Read(tiles[i]);}
            int seen=0;
            foreach(var t in tiles){Expect(t==tiles[seen]);seen++;}
            Read(seen);
            seen=0;
            foreach(var pos in positions){Expect(pos==positions[seen]);seen++;}
            Read(seen);
        }
    }
    void Series(){
        var region=new BoundsInt(-1,-1,0,3,3,1);
        Capture(region,true);Capture(region,false);
        Capture(new BoundsInt(3,4,0,1,1,1),true);
        var all=map.GetTiles(region,Allocator.Temp);
        Read(all.Length);
        for(int i=0;i<all.Length;i++)Read(all[i]);
        all.Dispose();
    }
    void Inventory(){
        using(var used=map.GetUsedTiles(Allocator.Temp)){
            Read(used.Length);Read(map.GetUsedTilesCount());
            int i=0;foreach(var t in used){Read(t);Expect(t==used[i++]);}
        }
        using(var sprites=map.GetUsedSprites(Allocator.Temp)){
            Read(sprites.Length);Read(map.GetUsedSpritesCount());
            int i=0;foreach(var t in sprites){Read(t);Expect(t==sprites[i++]);}
        }
        var small=new TileBase[2];Read(map.GetUsedTilesNonAlloc(small));Read(small[0]);Read(small[1]);
    }
    void Insert(Vector3Int p,Vector3Int d){
        Populate();map.InsertCells(p,d);
        Scan();Props(zero);Props(d);
    }
    void Delete(Vector3Int p,Vector3Int d){
        Populate();map.DeleteCells(p,d.x,d.y,d.z);
        Scan();Props(zero);Props(-d);
    }
    void Crop(){
        Populate();map.origin=new Vector3Int(-1,-1,0);map.size=new Vector3Int(3,2,1);
        Scan();map.ResizeBounds();Scan();map.CompressBounds();Scan();
    }
    void Batch(){
        var cells=new Tilemap.TileArray(3,Allocator.Temp);
        cells[0]=a;cells[1]=null;cells[2]=b;
        var row=new BoundsInt(-1,0,0,3,1,1);
        map.ClearAllTiles();
        map.SetTilesBlock(row,cells);Scan();
        var p=new NativeArray<Vector3Int>(3,Allocator.Temp);
        var colors=new NativeArray<Color>(3,Allocator.Temp);
        var matrices=new NativeArray<Matrix4x4>(3,Allocator.Temp);
        try{
            for(int i=0;i<3;i++){
                p[i]=new Vector3Int(i-1,0,0);colors[i]=new Color(i*.2f,.7f,.25f,.5f);
                matrices[i]=Matrix4x4.Scale(new Vector3(.5f,1,1));
            }
            cells[0]=c;cells[1]=a;cells[2]=b;
            map.SetTiles(p,cells);Scan();
            map.SetTiles(p,cells,colors,matrices,false);
            for(int i=0;i<3;i++)Props(p[i]);
            map.SetTiles(p,cells,colors,matrices,true);
            for(int i=0;i<3;i++)Props(p[i]);
            ITilemap parent=map;
            parent.RefreshTiles(p);
            for(int i=0;i<3;i++)Read(parent.GetTile(p[i]));
        }finally{p.Dispose();colors.Dispose();matrices.Dispose();cells.Dispose();}
    }
    void Entities(){
        var data=new TileData{sprite=b.sprite};
        var id=data.spriteEntityId;
        Expect(id==b.sprite.GetEntityId());data.spriteEntityId=a.sprite.GetEntityId();
        Expect(data.sprite==a.sprite);
        data.gameObject=gameObject;
        Expect(data.gameObjectEntityId==gameObject.GetEntityId());
        data.gameObjectEntityId=map.gameObject.GetEntityId();
        Expect(data.gameObject==map.gameObject);
    }
    void VerifyContext(){
        ITilemap view=map;
        var other=new ITilemap(map);
        Expect(!ReferenceEquals(view,map));
        Expect(ReferenceEquals(view,(ITilemap)map));
        Expect(!ReferenceEquals(other,view));
        Expect(view.GetComponent<Tilemap>()==map);
        Expect(other.GetComponent<TilemapRenderer>()==target);
        Read(view.origin);Read(other.size);
        Read(view.GetColor(zero));Read(other.GetTile<Tile>(zero));Read(other.GetSprite(zero));
        Expect(other.GetTileEntityId(zero)==a.GetEntityId());
        try{var none=new ITilemap(null);Read(0);}
        catch(ArgumentNullException){Read(1);}
        catch(ArgumentException){Read(2);}
        var animation=new TileAnimationEntityIdData{animationSpeed=.75f,animationStartTime=.15f,flags=TileAnimationFlags.UpdatePhysics};
        using(var ids=new NativeArray<EntityId>(new EntityId[]{a.sprite.GetEntityId(),b.sprite.GetEntityId()},Allocator.Temp)){
            animation.animatedSpritesEntityIds=ids;
            Read(animation.animationSpeed);Read(animation.animationStartTime);Read((int)animation.flags);
        }
    }
    void Overrides(){
        map.ClearAllTiles();map.SetTile(zero,a);
        map.SetColor(zero,Color.magenta);
        map.SetTransformMatrix(zero,Matrix4x4.Scale(new Vector3(2,3,1)));
        map.SetTileFlags(zero,TileFlags.LockTransform);
        MapInfo();
        map.RefreshTile(zero);MapInfo();
        map.SetTile(zero,c);MapInfo();
        map.SetTile(zero,a);MapInfo();
        map.SetTileFlags(zero,TileFlags.None);map.SetColor(zero,Color.black);
        map.SetTransformMatrix(zero,Matrix4x4.Translate(new Vector3(.5f,0,0)));
        map.InsertCells(zero,new Vector3Int(1,1,0));Status();Props(new Vector3Int(1,1,0));
        map.DeleteCells(zero,new Vector3Int(1,1,0));MapInfo();
    }
    void MapInfo(){Props(zero);Status();}
    int seen;
    void Once(Tilemap owner, NativeArray<Vector3Int> positions){
        if(owner!=map)return;
        seen++;
        Tilemap.tilemapPositionsChanged-=Once;
    }
    void Watch(Tilemap owner, Tilemap.SyncTile[] tiles){
        foreach(var item in tiles){
            Read(item.position);Read(item.tile);Read(item.tileData.sprite);Read(item.tileData.color);
            Read((int)item.tileData.flags);Read((int)item.tileData.colliderType);
        }
    }
    void Signals(){
        map.ClearAllTiles();Status();
        Tilemap.tilemapTileChanged+=Watch;Tilemap.tilemapPositionsChanged+=Once;
        var p=new Vector3Int(2,1,0);
        map.SetTiles(new Vector3Int[]{p,zero,new Vector3Int(-1,1,0)},new TileBase[]{b,a,c});Status();
        map.SetColor(zero,Color.blue);Status();
        map.SetColor(zero,Color.blue);Status();
        map.SetTransformMatrix(zero,Matrix4x4.identity);Status();
        map.SetTileFlags(zero,TileFlags.None);Status();
        map.SetColliderType(zero,Tile.ColliderType.None);Status();
        map.SetTile(zero,null);Status();
        map.SetTile(zero,null);Status();
        map.SetTile(p,b);Status();
        map.ClearAllTiles();Status();
        Read(seen);
        Tilemap.tilemapTileChanged-=Watch;Tilemap.tilemapPositionsChanged-=Once;
        map.SetTile(zero,b);Status();Read(seen);
    }
    void Updates(){
        var p=new Vector3Int(1,0,0);
        map.SetTile(zero,a);map.SetTile(p,b);Status();
        var colors=new[]{Color.gray,Color.cyan,Color.yellow};
        var changes=new TileChangeData[3];
        for(int i=0;i<3;i++){
            var pos=i==1?p:zero;
            changes[i]=new TileChangeData(pos,i==0?c:i==1?a:b,colors[i],Matrix4x4.Translate(new Vector3(i,0,0)));
        }
        map.SetTiles(changes,true);MapInfo();Props(p);
        map.SetTiles(changes,false);MapInfo();Props(p);
        map.RefreshAllTiles();MapInfo();Props(p);
    }
    void Repeats(int method){
        var order=new TileBase[]{null,a,b,c};
        for(int start=0;start<4;start++)
            for(int first=0;first<4;first++)
                for(int last=0;last<4;last++){
                    map.ClearAllTiles();
                    if(start>0)map.SetTile(new TileChangeData(zero,order[start],Color.magenta,Matrix4x4.Translate(new Vector3(3,0,0))),true);
                    events=eventPositions=syncs=syncPositions=0;
                    if(method==0)map.SetTiles(new[]{zero,zero},new[]{order[first],order[last]});
                    else{
                        var one=new TileChangeData(zero,order[first],Color.green,Matrix4x4.Translate(new Vector3(1,0,0)));
                        var two=new TileChangeData(zero,order[last],Color.blue,Matrix4x4.Translate(new Vector3(2,0,0)));
                        map.SetTiles(new[]{one,two},method==2);
                    }
                    Status();Props(zero);
                }
    }
    void Defaults(){
        map.ClearAllTiles();
        var t=ScriptableObject.CreateInstance<Tile>();
        t.sprite=a.sprite;t.flags=TileFlags.None;
        t.color=Color.red;t.transform=Matrix4x4.Translate(new Vector3(3,0,0));
        map.SetTile(zero,t);MapInfo();
        map.SetTile(zero,a);MapInfo();
        map.SetTile(zero,t);MapInfo();
        map.SetColor(zero,Color.white);map.SetTransformMatrix(zero,Matrix4x4.identity);MapInfo();
        map.SetTile(zero,c);MapInfo();
        map.SetTile(zero,t);MapInfo();
        map.SetTile(zero,null);map.SetTile(zero,t);MapInfo();
        t.color=Color.blue;t.transform=Matrix4x4.Translate(new Vector3(6,0,0));map.RefreshTile(zero);MapInfo();
        t.flags=TileFlags.LockAll;map.RefreshTile(zero);MapInfo();
        map.SetTile(zero,a);MapInfo();
        map.SetTile(zero,t);MapInfo();
        map.ClearAllTiles();
        Destroy(t);
    }
    void Factories(){
        var t=(Tile)ScriptableObject.CreateInstance(typeof(Tile));
        var two=(Tile)ScriptableObject.CreateInstance("Tile");
        Expect(t!=null&&two!=null&&t!=two);
        Read(t.sprite);Read(t.color);Read((int)t.flags);Read((int)t.colliderType);Read(t.transform.m00);
        Read(two.sprite);Read(two.color);Read((int)two.flags);Read((int)two.colliderType);Read(two.transform.m00);
        t.sprite=b.sprite;t.flags=TileFlags.LockAll;t.color=Color.cyan;
        t.colliderType=Tile.ColliderType.Grid;
        t.transform=Matrix4x4.Translate(new Vector3(4,0,0));
        var duplicate=Instantiate(t);
        Expect(duplicate!=t&&duplicate.sprite==b.sprite);
        t.sprite=a.sprite;t.color=Color.red;t.flags=TileFlags.None;
        Expect(duplicate.sprite==b.sprite&&duplicate.color==Color.cyan);
        map.SetTile(zero,duplicate);MapInfo();
        map.SetTile(zero,t);MapInfo();
        map.SetTile(zero,two);MapInfo();
        map.ClearAllTiles();
        Destroy(t);Destroy(two);Destroy(duplicate);
    }
    void Roll(){
        switch(phase){
            case 0: Begin();Populate();break;
            case 1: VerifyContext();break;
            case 2: Overrides();break;
            case 3: Signals();break;
            case 4: Updates();break;
            case 5: Repeats(0);break;
            case 6: Repeats(1);break;
            case 7: Repeats(2);break;
            case 8: Defaults();break;
            case 9: Factories();break;
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            Roll();phaseChecks[phase]=checks;phaseValues[phase]=count;complete=++phase==10;
        }catch(Exception e){failure=e.ToString();Debug.LogError(failure);}
    }
}
