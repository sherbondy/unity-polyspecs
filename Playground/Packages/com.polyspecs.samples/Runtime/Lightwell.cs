using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Arcade
{
    /// <summary>Rotate copper paths until the sun powers all three lamps. Play with a ray or fingertip.</summary>
    public sealed class Lightwell : MonoBehaviour
    {
        public XRSimpleInteractable[] tiles;
        public XRSimpleInteractable hint,undo,reset;
        public Mesh[] shapes;
        public MeshFilter[] wires;
        public Renderer[] filaments;
        public Renderer[] stars=new Renderer[3];
        public Transform marker;
        public TextMesh stageLabel,progress,prompt,action;
        public Material cool,warm;
        public AudioSource speaker;
        public AudioClip tick,bloom;
        public int level,moves,lamps;
        public int marked=-1;
        public const int Source=10,Size=5,Count=Size*Size;
        static readonly int[] ends={2,14,22};
        static readonly int[] masks={1,3,5,7};
        static readonly Vector2Int[] across={Vector2Int.up,Vector2Int.right,Vector2Int.down,Vector2Int.left};
        readonly Dictionary<IXRSelectInteractable,int> index=new Dictionary<IXRSelectInteractable,int>();
        readonly Queue<Vector2Int> frontier=new Queue<Vector2Int>();
        readonly HashSet<Vector2Int> live=new HashSet<Vector2Int>();
        readonly Stack<int> turns=new Stack<int>();
        readonly int[] ports=new int[Count];
        readonly float[] angles=new float[Count],delay=new float[Count];
        readonly bool[] glowing=new bool[Count];
        int[] goal;
        bool animating;

        // Rows run from bottom to top. A bit is a port in compass order, starting at north.
        public static bool Terminal(int i)=>i==Source||i==2||i==14||i==22;
        static int Spin(int v)=>((v<<1)&15)|(v>>3);
        static Vector2Int Address(int i)=>new Vector2Int(i%Size,i/Size);
        static void Join(int[] field,params int[] route)
        {
            for(int i=1;i<route.Length;i++){
                int a=route[i-1],b=route[i];
                for(int side=0;side<4;side++){
                    if(Address(a)+across[side]!=Address(b))continue;
                    field[a]|=1<<side;
                    field[b]|=1<<((side+2)%4);
                    break;
                }
            }
        }

        /// <summary>Build the undirected edges of one solved board. The editor and player use the same recipe.</summary>
        public static int[] Circuit(int stage)
        {
            var field=new int[Count];
            if(stage==0){
                Join(field,10,11,12,13,14);
                Join(field,11,16,17,22);
                Join(field,13,8,7,2);
            }else if(stage==1){
                Join(field,10,5,6,11,12,17,18,13,14);
                Join(field,6,1,2);
                Join(field,17,16,21,22);
            }else{
                Join(field,10,15,20,21,16,11,6,1,2);
                Join(field,16,17,12,7,8,9,14);
                Join(field,17,18,23,22);
            }
            return field;
        }
        /// <summary>Return the port masks at the start of a puzzle.</summary>
        public static int[] Scrambled(int stage)
        {
            var field=Circuit(stage);
            int[] clicks=stage==0?new[]{12,16,8}:
                stage==1?new[]{6,1,12,18,18,16,21}:new[]{20,16,16,11,1,17,7,8,9,18,23,23};
            foreach(int i in clicks)field[i]=Spin(Spin(Spin(field[i])));
            return field;
        }
        /// <summary>Choose a shared mesh and clockwise quarter turns for any nonempty cell.</summary>
        public static int Shape(int bits,out int quarterTurns)
        {
            for(int k=0;k<masks.Length;k++){
                int v=masks[k];
                for(quarterTurns=0;quarterTurns<4;quarterTurns++){
                    if(v==bits)return k;
                    v=Spin(v);
                }
            }
            throw new System.ArgumentException("A wire needs one to three ports.");
        }

        void OnEnable()
        {
            for(int i=0;i<Count;i++){
                if(!tiles[i])continue;
                index.Add(tiles[i],i);
                tiles[i].selectEntered.AddListener(Choose);
            }
            hint.selectEntered.AddListener(Guide);
            undo.selectEntered.AddListener(Back);
            reset.selectEntered.AddListener(Clear);
            Load(0);
        }
        void OnDisable()
        {
            foreach(var tile in tiles)if(tile)tile.selectEntered.RemoveListener(Choose);
            index.Clear();
            hint.selectEntered.RemoveListener(Guide);
            undo.selectEntered.RemoveListener(Back);
            reset.selectEntered.RemoveListener(Clear);
        }
        void Choose(SelectEnterEventArgs args)
        {
            if(index.TryGetValue(args.interactableObject,out int cell))Rotate(cell);
        }
        void Back(SelectEnterEventArgs args)=>Undo();
        void Clear(SelectEnterEventArgs args)=>ResetBoard();
        void Guide(SelectEnterEventArgs args)=>Hint();

        /// <summary>Restore this puzzle and clear its move history.</summary>
        public void ResetBoard()=>Load(level);
        void Load(int stage)
        {
            turns.Clear();
            Mark(-1);
            level=stage;
            lamps=moves=0;
            foreach(var star in stars)star.sharedMaterial=cool;
            goal=Circuit(stage);
            int[] start=Scrambled(stage);
            for(int i=0;i<Count;i++){
                ports[i]=start[i];
                angles[i]=delay[i]=0;
                glowing[i]=false;
                if(tiles[i])tiles[i].gameObject.SetActive(ports[i]!=0);
                if(ports[i]==0)continue;
                int mesh=Shape(ports[i],out int angle);
                var path=wires[i];
                path.sharedMesh=shapes[mesh];
                path.transform.localRotation=Quaternion.Euler(0,0,-90*angle);
                filaments[i].sharedMaterial=cool;
            }
            stageLabel.text="PUZZLE  "+(stage+1)+" / 3";
            Connect(true);
        }

        /// <summary>Turn an available switch clockwise. Mesh rotation never changes a hit target.</summary>
        public void Rotate(int i)
        {
            if(i<0||i>=Count||Terminal(i)||ports[i]==0||lamps==3)return;
            turns.Push(i);
            ports[i]=Spin(ports[i]);
            angles[i]-=90;
            Connect(false);
        }
        /// <summary>Back out a single quarter turn, even while its animation is playing.</summary>
        public void Undo()
        {
            if(turns.Count==0){prompt.text="No turns yet";return;}
            int i=turns.Pop();
            ports[i]=Spin(Spin(Spin(ports[i])));
            angles[i]+=90;
            Connect(false);
        }
        void Mark(int i)
        {
            marked=i;
            marker.gameObject.SetActive(i>=0);
            if(i>=0)marker.localPosition=tiles[i].transform.localPosition+new Vector3(0,0,-.024f);
        }
        /// <summary>Show one correction along the powered path. A completed puzzle advances instead.</summary>
        public void Hint()
        {
            if(lamps==3){Load((level+1)%3);return;}
            int first=-1;
            for(int i=0;i<Count;i++){
                if(ports[i]==goal[i])continue;
                var cell=Address(i);
                if(live.Contains(cell)){first=i;break;}
                // Prefer a break on the edge of the powered area over a remote corner.
                if(first>=0)continue;
                for(int side=0;side<4;side++)
                    if((goal[i]&(1<<side))!=0&&live.Contains(cell+across[side])){first=i;break;}
            }
            if(first<0)return;
            Mark(first);
            int count=0,v=ports[first];
            while(v!=goal[first]&&count<4){v=Spin(v);count++;}
            prompt.text=count==1?"Turn once":count==2?"Turn twice":"Turn 3 times";
        }
        void Light(int i,bool on)
        {
            glowing[i]=on;
            var shade=on?warm:cool;
            filaments[i].sharedMaterial=shade;
            for(int k=0;k<ends.Length;k++)if(ends[k]==i)stars[k].sharedMaterial=shade;
        }
        void Connect(bool loading)
        {
            Mark(-1);
            live.Clear();
            frontier.Clear();
            live.Add(Address(Source));
            frontier.Enqueue(Address(Source));
            delay[Source]=0;
            while(frontier.Count>0){
                var at=frontier.Dequeue();
                int i=at.y*Size+at.x;
                for(int side=0;side<4;side++){
                    if((ports[i]&(1<<side))==0)continue;
                    var next=at+across[side];
                    if(next.x<0||next.x>=Size||next.y<0||next.y>=Size)continue;
                    int j=next.y*Size+next.x;
                    if((ports[j]&(1<<((side+2)%4)))==0||!live.Add(next))continue;
                    delay[j]=glowing[j]?0:delay[i]+.032f;
                    frontier.Enqueue(next);
                }
            }
            for(int i=0;i<Count;i++){
                if(!live.Contains(Address(i))){
                    delay[i]=0;
                    if(glowing[i])Light(i,false);
                }else if(delay[i]==0&&!glowing[i])Light(i,true);
            }
            int before=lamps;
            lamps=0;
            foreach(int i in ends)if(live.Contains(Address(i)))lamps++;
            moves=turns.Count;
            progress.text=lamps+" / 3  stars";
            prompt.text=lamps==3?(level==2?"All three lit!":"Puzzle solved!"):moves==0?"Tap a path to turn":moves==1?"1 turn":moves+" turns";
            action.text=lamps==3?(level==2?"Replay":"Next"):"Hint";
            if(!loading)speaker.PlayOneShot(lamps>before?bloom:tick);
            animating=true;
        }
        void Update()
        {
            if(!animating)return;
            animating=false;
            float dt=Time.deltaTime;
            for(int i=0;i<Count;i++){
                if(angles[i]!=0){
                    float next=Mathf.MoveTowards(angles[i],0,dt*720);
                    var path=wires[i].transform;
                    path.localRotation=path.localRotation*Quaternion.Euler(0,0,angles[i]-next);
                    angles[i]=next;
                    animating|=next!=0;
                }
                if(delay[i]<=0)continue;
                delay[i]-=dt;
                if(delay[i]<=0)Light(i,true);
                else animating=true;
            }
        }
    }
}
