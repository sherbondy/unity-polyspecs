using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Serialization;

// Exercise a game save through the public Unity APIs. Keep managed graph
// records and transient scene handles in separate saves.
public sealed class SaveTrial : MonoBehaviour
{
    public int count,phase,checks;
    public float[] samples=new float[8192];
    public int[] phaseChecks=new int[32],phaseValues=new int[32];
    public bool complete;
    [NonSerialized] public string failure;
    void Read(float n){samples[count++]=n;}
    void Check(bool ok){
        if(!ok)throw new Exception("Save check "+checks+" at "+phase);
        checks++;
    }

    [Serializable] public class Item {
        [FormerlySerializedAs("value")] public int amount=17;
        [SerializeField] string label="New";
        public string Label(){return label;}
    }
    [Serializable] public class Inventory {
        public Item active;
        public List<Item> owned;
        public Item[] slots;
        public int[] empty;
        public string account;
        public int level=3;
        public bool unlocked;
        public long receipt;
        public ulong seed;
        public char symbol;
        public Vector3 goal=new Vector3(-4,8,11);
        [NonSerialized] public int temporary;
    }

    public interface IRoute {}
    [Serializable] public abstract class Waypoint : IRoute {
        public int cost;
        [SerializeReference] public Waypoint next;
    }
    [Serializable] public sealed class Station : Waypoint, ISerializationCallbackReceiver {
        public int code;
        public static int written,read;
        public void OnBeforeSerialize(){written++;}
        public void OnAfterDeserialize(){read++;}
    }
    [Serializable] public sealed class Portal : Waypoint {
        public Vector3 destination;
    }
    [Serializable] public class Route : ISerializationCallbackReceiver {
        public int stage;
        [SerializeReference] public Waypoint start;
        [SerializeReference] public List<IRoute> pins;
        [SerializeReference] public object selected;
        [NonSerialized] public int loaded;
        public void OnBeforeSerialize(){}
        public void OnAfterDeserialize(){loaded=Station.read;}
    }
    [Serializable] public class World {
        public AnimationCurve curve;
        public Gradient ramp;
        public RectOffset borders;
        public Pose spawn;
        public Hash128 checksum;
        public BoundsInt cells;
        public LayerMask mask;
        public Color32 color;
        public Matrix4x4 matrix;
    }
    [Serializable] public class Handles {
        public GameObject actor;
        public Transform origin;
        public MonoBehaviour script;
        public UnityEngine.Object missing;
    }
    Inventory bag;
    Route route;
    World map;
    string saved,path;
    void Inspect(Item it){
        Check(it!=null);
        Read(it.amount);Read(it.Label().Length);
    }
    void InventoryCheck(){
        Inspect(bag.active);
        foreach(var it in bag.owned)Inspect(it);
        foreach(var it in bag.slots)Inspect(it);
        Read(bag.level);Read(bag.goal.x);Read(bag.goal.y);Read(bag.goal.z);
        Read(bag.unlocked?1:0);
        Check(bag.temporary==0);
    }
    void Inspect(Route data,int length){
        Check(data.loaded==length-1);Check(data.pins.Count==length+2);
        Check(data.start==data.pins[0]);Check(data.pins[length]==null);
        Check(data.pins[length+1]==data.start);Check(data.pins[1]==data.selected);
        var current=data.start;
        for(int j=0;j<length;j++){
            Check(current==data.pins[j]);
            Read(current.cost);
            if(j==1){
                var p=(Portal)current;
                Read(p.destination.x);Read(p.destination.y);Read(p.destination.z);
            }else Read(((Station)current).code);
            current=current.next;
        }
        Check(current==data.start);Read(data.stage);
    }
    Route MakeRoute(int n){
        var r=new Route{pins=new List<IRoute>(),stage=n};
        Waypoint tail=null;
        for(int j=0;j<n;j++){
            Waypoint p;
            if(j==1){
                p=new Portal{destination=new Vector3(1,-4,n)};
                r.selected=p;
            }else p=new Station{code=j*19-n};
            p.cost=3+j*j;
            if(tail==null)r.start=p;else tail.next=p;
            tail=p;
            r.pins.Add(p);
        }
        tail.next=r.start;
        r.pins.Add(null);
        r.pins.Add(r.start);
        return r;
    }
    void MapCheck(World world){
        Check(world.checksum==map.checksum);
        Check(world.mask.value==-3&&world.cells==map.cells);
        Check(world.spawn.position==map.spawn.position&&world.spawn.rotation==map.spawn.rotation);
        Check(world.color.r==252&&world.color.a==92);
        Read(world.cells.size.x);Read(world.cells.position.y);Read(world.color.b);
        Read(world.borders.horizontal);Read(world.borders.vertical);
        Read((int)world.curve.preWrapMode);Read((int)world.curve.postWrapMode);
        for(int i=0;i<16;i++)Read(world.matrix[i]);
        for(int i=-20;i<=52;i++){
            Read(world.curve.Evaluate(i/32f));
            var tint=world.ramp.Evaluate(i/32f);
            Read(tint.r);Read(tint.g);Read(tint.b);Read(tint.a);
        }
    }
    void Exercise(){
        switch(phase){
            case 0:{
                bag=JsonUtility.FromJson<Inventory>("{}");
                Check(bag.empty==null&&bag.account==null&&bag.slots==null);
                Check(bag.owned!=null&&bag.owned.Count==0);
                Check(bag.active.amount==17&&bag.active.Label()=="New");
                bag=JsonUtility.FromJson<Inventory>("{\"owned\":[{\"label\":\"Cherry\",\"amount\":4},{}],\"slots\":[{\"amount\":3}],\"goal\":{\"y\":7},\"temporary\":15}");
                Check(bag.owned[0].Label()=="Cherry"&&bag.goal.x==-4);
                InventoryCheck();
                break;
            }
            case 1:{
                var active=bag.active;var list=bag.owned;var array=bag.slots;
                var left=bag.owned[0];var right=bag.slots[0];
                JsonUtility.FromJsonOverwrite("{\"active\":null,\"owned\":[{},{}],\"slots\":[{}],\"level\":18,\"level\":9,\"goal\":{\"x\":19}}",bag);
                Check(bag.active==active&&bag.owned==list&&bag.slots==array);
                Check(bag.owned[0]==left&&bag.slots[0]==right);
                Check(bag.level==18);InventoryCheck();
                JsonUtility.FromJsonOverwrite("{\"owned\":[{},null,{\"value\":9}],\"slots\":[{},{}],\"account\":\"Mira Ω\",\"unlocked\":true}",bag);
                Check(bag.owned==list&&bag.slots!=array);
                Check(bag.owned[0]!=left&&bag.slots[0]!=right);
                Check(bag.owned[2].amount==17);
                InventoryCheck();
                break;
            }
            case 2:{
                bag.receipt=long.MinValue+5;bag.seed=ulong.MaxValue-17;bag.symbol='Ω';
                saved=JsonUtility.ToJson(bag,true);
                Check(saved.Contains("18446744073709551598")&&saved.Contains("-9223372036854775803"));
                Check(!saved.Contains("temporary"));
                path=Path.Combine(Application.temporaryCachePath,"PolySpecs-Inventory-Checks.json");
                if(File.Exists(path))throw new InvalidOperationException("Use an empty temporary data store.");
                File.WriteAllText(path,saved);
                Check(File.Exists(path));Read(1);
                break;
            }
            case 3:{
                var contents=File.ReadAllText(path);
                File.Delete(path);
                Check(!File.Exists(path)&&saved==contents);
                bag=(Inventory)JsonUtility.FromJson(contents,typeof(Inventory));
                Check(bag.seed==ulong.MaxValue-17&&bag.receipt==long.MinValue+5);
                Check(bag.symbol=='Ω'&&bag.account=="Mira Ω");
                InventoryCheck();
                break;
            }
            case 4:case 5:case 6:{
                int n=phase==4?3:phase==5?17:61;
                route=MakeRoute(n);
                Station.written=Station.read=0;
                saved=JsonUtility.ToJson(route,phase==5);
                Check(Station.written==n-1);
                Check(saved.Contains("RefIds")&&saved.Contains("Station")&&saved.Contains("Portal"));
                route=JsonUtility.FromJson<Route>(saved);
                Check(Station.read==n-1);
                Inspect(route,n);
                break;
            }
            case 7:{
                var root=route.start;var pins=route.pins;
                Station.read=0;
                JsonUtility.FromJsonOverwrite("{\"stage\":7}",route);
                Check(route.stage==7&&route.start==root&&route.pins==pins&&Station.read==0);
                JsonUtility.FromJsonOverwrite(saved,route);
                Check(route.start!=root&&Station.read==60);
                Inspect(route,61);
                break;
            }
            case 8:{
                var gradient=new Gradient();
                gradient.SetKeys(new[]{new GradientColorKey(Color.blue,0),new GradientColorKey(Color.red,.45f),new GradientColorKey(Color.green,1)},
                    new[]{new GradientAlphaKey(.25f,.1f),new GradientAlphaKey(1,.82f)});
                var curve=AnimationCurve.EaseInOut(0,-1,1,2);
                curve.preWrapMode=WrapMode.Loop;
                curve.postWrapMode=WrapMode.PingPong;
                map=new World{curve=curve,ramp=gradient,borders=new RectOffset(1,5,3,4),spawn=new Pose(new Vector3(4,5,6),Quaternion.identity),
                    checksum=Hash128.Parse("123456789abcdef00123456789abcdef"),cells=new BoundsInt(1,2,3,4,5,6),
                    mask=-3,color=new Color32(252,120,15,92),matrix=Matrix4x4.TRS(new Vector3(-3,4,15),Quaternion.identity,new Vector3(1,3,4))};
                saved=JsonUtility.ToJson(map);
                Check(saved.Contains("m_Curve")&&saved.Contains("m_NumAlphaKeys")&&saved.Contains("123456789abcdef00123456789abcdef"));
                MapCheck(map);
                break;
            }
            case 9:{
                var world=JsonUtility.FromJson<World>(saved);
                MapCheck(world);
                var pose=JsonUtility.FromJson<Pose>(JsonUtility.ToJson(world.spawn));
                Check(pose.position==world.spawn.position);
                var grid=new RectInt(13,6,2,3);
                var text=JsonUtility.ToJson(grid);
                Check(text.Contains("m_XMin"));
                Check(JsonUtility.FromJson<RectInt>(text)==grid);
                break;
            }
            case 10:{
                var origin=new Handles{actor=gameObject,origin=transform,script=this};
                string json=JsonUtility.ToJson(origin);
                var copy=JsonUtility.FromJson<Handles>(json);
                Check(copy.actor==gameObject&&copy.origin==transform&&copy.script==this&&copy.missing==null);
                Check(json.Contains("instanceID"));Read(1);
                break;
            }
            case 11:{
                for(int i=1;i<33;i++){
                    var entry=JsonUtility.FromJson<Item>("{\"amount\":"+i+",\"label\":\"Gear\"}");
                    Check(entry.Label()=="Gear"&&entry.amount==i);
                    Inspect(entry);
                }
                break;
            }
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            Exercise();
            phaseChecks[phase]=checks;phaseValues[phase]=count;
            complete=++phase==12;
        }catch(Exception ex){failure=ex.ToString();Debug.LogError(failure);}
    }
}
