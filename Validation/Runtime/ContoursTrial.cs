using System;
using UnityEngine.Tilemaps;
using UnityEngine;

// The same unmodified player script runs in the Unity reference player
// and the signed standalone Lens. The recorder only reads these fields.
public sealed class ContoursTrial : MonoBehaviour
{
    public PolygonCollider2D polygon,source;
    public CompositeCollider2D composite;
    public Tilemap map;
    public Tile tile;
    public TilemapCollider2D cells;
    public int count,phase,checks;
    public float[] samples=new float[8192];
    public int[] phaseChecks=new int[24],phaseValues=new int[24];
    public bool complete;
    [NonSerialized] public string failure;

    void Read(float x){samples[count++]=x;}
    void Read(Vector2 p){Read(p.x);Read(p.y);}
    void Expect(bool ok){
        if(!ok)throw new Exception("Contours check "+checks+" at "+phase);
        checks++;
    }

    Vector2[] Box(float r)=>new[]{new Vector2(-r,-r),new Vector2(r,-r),new Vector2(r,r),new Vector2(-r,r)};
    void Sample(Collider2D c,float x,float y){
        Read(c.OverlapPoint(new Vector2(x,y))?1:0);
    }
    void Coverage(Collider2D c){
        Physics2D.SyncTransforms();
        Sample(c,0,0);Sample(c,.5f,.5f);Sample(c,1.5f,.1f);Sample(c,2.25f,.2f);
        Sample(c,3.3f,.1f);Sample(c,-.25f,-.25f);Sample(c,.8f,.8f);
        Sample(c,0,1.2f);Sample(c,1,1.2f);Sample(c,-1.1f,0);Sample(c,.2f,-1.23f);
        Read(c.bounds.center);Read(c.bounds.size);
    }
    void Contour(PolygonCollider2D c,int code){
        c.pathCount=code==2?3:(code<4?2:1);
        if(code==4){
            c.SetPath(0,new[]{Vector2.zero,Vector2.one,Vector2.up,Vector2.right});
        }else if(code==5){
            c.SetPath(0,new[]{Vector2.zero,new Vector2(3,0),new Vector2(1.55f,1),new Vector2(3,2),new Vector2(0,2),new Vector2(.5f,1)});
        }else{
            c.SetPath(0,Box(2));
            if(code==3)c.SetPath(1,new[]{Vector2.down,new Vector2(3,-1),new Vector2(3,1),Vector2.up});
            else{
                if(code==1)c.SetPath(1,new[]{Vector2.one,new Vector2(1,-1),-Vector2.one,new Vector2(-1,1)});
                else c.SetPath(1,Box(1));
                if(code==2)c.SetPath(2,Box(.3f));
            }
        }
    }
    void Roll(){
        if(phase<6){
            Contour(polygon,phase);
            Contour(source,phase);
            Read(polygon.pathCount);Read(polygon.GetTotalPointCount());
            for(int i=0;i<2;i++){
                polygon.useDelaunayMesh=i==1;
                composite.useDelaunayMesh=i==1;
                composite.GenerateGeometry();
                Expect(polygon.useDelaunayMesh==composite.useDelaunayMesh);
                Coverage(polygon);Coverage(composite);
            }
        }else if(phase==6){
            foreach(int n in new[]{3,4,5,6,7,8,9,10,12,16,31,64}){
                polygon.CreatePrimitive(n,new Vector2(2,3),new Vector2(.1f,-.2f));
                Expect(polygon.pathCount==1&&polygon.GetTotalPointCount()==n);
                foreach(var p in polygon.GetPath(0))Read(p);
                Coverage(polygon);
            }
        }else if(phase==7){
            foreach(byte alpha in new byte[]{0,199,200,201,254,255})for(int i=0;i<2;i++){
                var ok=polygon.CreateFromSprite(tile.sprite,1,alpha,i==1,false);
                Expect(ok);Read(polygon.pathCount);
                Coverage(polygon);
            }
            var empty=new Texture2D(16,16,TextureFormat.RGBA32,false);
            empty.SetPixels32(new Color32[256]);empty.Apply();
            var blank=Sprite.Create(empty,new Rect(0,0,16,16),new Vector2(.5f,.5f),8);
            Expect(!polygon.CreateFromSprite(blank));
            Expect(polygon.GetTotalPointCount()==5);
            Destroy(blank);Destroy(empty);
        }else if(phase==8){
            map.SetTile(Vector3Int.zero,tile);
            cells.ProcessTilemapChanges();
            foreach(bool mode in new[]{false,true,false}){
                cells.useDelaunayMesh=mode;
                Expect(!cells.hasTilemapChanges);
                Read(cells.useDelaunayMesh?1:0);
                Read(cells.shapeCount);
                Coverage(cells);
                var group=new PhysicsShapeGroup2D();
                Read(cells.GetShapes(group));
                Read(group.vertexCount);
                for(int j=0;j<group.shapeCount;j++){
                    var shape=group.GetShape(j);
                    Read(shape.vertexCount);
                    for(int k=0;k<shape.vertexCount;k++)Read(group.GetShapeVertex(j,k));
                }
            }
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            Roll();phaseChecks[phase]=checks;phaseValues[phase]=count;complete=++phase==9;
        }catch(Exception e){failure=e.ToString();Debug.LogError(failure);}
    }
}
