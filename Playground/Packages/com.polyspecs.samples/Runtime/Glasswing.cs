using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.EnhancedTouch;
using Contact=UnityEngine.InputSystem.EnhancedTouch.Touch;
using Phase=UnityEngine.InputSystem.TouchPhase;

namespace PolySpecs.Arcade
{
    /// <summary>Guide a butterfly between five pairs of flowers. Each wing has its own touch owner and release state.</summary>
    public sealed class Glasswing : MonoBehaviour
    {
        public Camera view;
        public Transform butterfly,body,restart;
        public Transform[] wings,tips,flowers,pollen,guides,stars;
        public GameObject[] rings,lit;
        public TextMesh instruction,resetLabel;
        public Vector2[] leftTargets,rightTargets;
        [Range(.2f,.65f)] public float radius=.45f;
        [Range(.1f,1)] public float settleSeconds=.42f;

        /// <summary>Number of completed flower pairs in the current flight.</summary>
        public int Blooms {get;private set;}
        /// <summary>True after finishing the last pair.</summary>
        public bool Complete=>Blooms==leftTargets.Length;
        /// <summary>Touch contacts currently controlling the wings. A single contact can solve both sides in succession.</summary>
        public int HeldWings=>(owners[0]!=0?1:0)+(owners[1]!=0?1:0);
        /// <summary>Progress of the current pair's confirmation animation.</summary>
        public float Progress=>Mathf.Clamp01(settled/settleSeconds);

        Vector2[] points=new Vector2[2],starts=new Vector2[2],goals=new Vector2[2];
        int[] owners=new int[2];
        float[] grip=new float[2];
        int resetId;
        bool resetHover,waiting;
        float clock,settled,transition,restartScale=1;
        const float CameraHeight=6;

        void OnEnable()=>EnhancedTouchSupport.Enable();
        void OnDisable()
        {
            CancelHolds();
            EnhancedTouchSupport.Disable();
        }
        void OnApplicationPause(bool paused){if(paused)CancelHolds();}
        void OnApplicationFocus(bool focused){if(!focused)CancelHolds();}

        void CancelHolds()
        {
            for(int i=0;i<2;i++)if(owners[i]!=0)points[i]=starts[i];
            Release();
        }
        void Start()=>NewFlight();

        void Release()
        {
            owners[0]=owners[1]=resetId=0;
            settled=0;
        }

        /// <summary>Return both wings to the first pair and clear all input captures.</summary>
        public void NewFlight()
        {
            Blooms=0;
            points[0]=new Vector2(-1.62f,.08f);
            points[1]=new Vector2(1.62f,.08f);
            for(int i=0;i<lit.Length;i++)lit[i].SetActive(false);
            resetLabel.text="Reset";
            BeginPair();
            Pose();
        }

        void BeginPair()
        {
            Release();waiting=false;transition=0;
            goals[0]=leftTargets[Blooms];goals[1]=rightTargets[Blooms];
            for(int i=0;i<2;i++)
            {
                flowers[i].gameObject.SetActive(true);
                flowers[i].localPosition=new Vector3(goals[i].x,goals[i].y,-.03f);
            }
            instruction.text=Blooms==0?"Drag each wing light to its flower":"Match both flowers";
        }

        static bool InButton(Vector2 p)=>p.x>2.96f&&p.x<4.61f&&p.y>2.04f&&p.y<2.91f;
        Vector2 Position(Vector2 pixel)=>view.ScreenToWorldPoint(new Vector3(pixel.x,pixel.y,0));

        void Follow(int id,Vector2 point,bool began,bool ended,bool canceled)
        {
            if(id==0)return;
            if(resetId==id){
                resetHover=InButton(point);
                if(ended){
                    resetId=0;
                    if(resetHover&&!canceled)NewFlight();
                }
                return;
            }
            if(began&&InButton(point)){
                if(resetId==0){resetId=id;resetHover=true;}
                return;
            }
            if(waiting||Complete)return;
            int side=owners[0]==id?0:owners[1]==id?1:-1;
            if(side<0){
                if(!began||Mathf.Abs(point.x)>4.55f||point.y< -2.18f||point.y>2.02f)return;
                side=point.x<0?0:1;
                if(owners[side]!=0)return;
                owners[side]=id;
                starts[side]=points[side];
            }
            if(canceled){points[side]=starts[side];settled=0;}
            else{
                float x=side==0?Mathf.Clamp(point.x,-3.82f,-.94f):Mathf.Clamp(point.x,.94f,3.82f);
                points[side]=new Vector2(x,Mathf.Clamp(point.y,-1.48f,1.4f));
                if(ended&&Vector2.Distance(goals[side],points[side])<radius*1.25f)points[side]=goals[side];
            }
            if(ended)owners[side]=0;
        }

        void Update()
        {
            float dt=Mathf.Min(.1f,Time.unscaledDeltaTime);
            clock+=dt;
            float size=CameraHeight*.5f*Mathf.Max(1,1.6f/view.aspect);
            if(Mathf.Abs(view.orthographicSize-size)>.001f)view.orthographicSize=size;
            var mouse=Mouse.current;
            var cursor=mouse!=null?mouse.position.ReadValue():Vector2.zero;
            bool hasMouse=mouse!=null&&float.IsFinite(cursor.x)&&float.IsFinite(cursor.y);
            resetHover=hasMouse&&InButton(Position(cursor));
            var contacts=Contact.activeTouches;
            // A real contact takes precedence over any mouse drag. A
            // release that happens during touch must not strand the mouse.
            if((!hasMouse||contacts.Count!=0)&&(owners[0]==-1||owners[1]==-1||resetId==-1))
                Follow(-1,Vector2.zero,false,true,true);
            foreach(var t in contacts)
                Follow(t.touchId,Position(t.screenPosition),t.began,t.ended,t.phase==Phase.Canceled);
            // A desktop mouse can play both sides in turn. The simulated
            // mouse over a real touch must never claim a second wing.
            if(hasMouse&&contacts.Count==0){
                var button=mouse.leftButton;
                if(button.isPressed||button.wasReleasedThisFrame)
                    Follow(-1,Position(cursor),button.wasPressedThisFrame,button.wasReleasedThisFrame,false);
            }
            if(waiting){
                transition+=dt;
                if(transition>=.66f){
                    if(!Complete)BeginPair();
                    else{
                        waiting=false;flowers[0].gameObject.SetActive(false);flowers[1].gameObject.SetActive(false);
                    }
                }
            }else if(!Complete){
                bool left=Vector2.Distance(points[0],goals[0])<radius;
                bool right=Vector2.Distance(points[1],goals[1])<radius;
                settled=left&&right?settled+dt:0;
                if(settled>=settleSeconds){
                    points[0]=goals[0];points[1]=goals[1];
                    owners[0]=owners[1]=0;
                    lit[Blooms].SetActive(true);
                    Blooms++;waiting=true;transition=0;
                    if(Complete){resetLabel.text="Again";instruction.text="All five flowers are awake";}
                    else instruction.text="Pair matched";
                }else if(left&&right)instruction.text="Hold still";
                else if(left||right)instruction.text=left?"Move the coral light":"Move the mint light";
                else instruction.text=Blooms==0?"Drag each wing light to its flower":"Match both flowers";
            }else{
                float wave=Mathf.Sin(clock*2.4f);
                for(int i=0;i<2;i++){
                    var rest=new Vector2((i==0?-1:1)*(1.57f+wave*.15f),wave*.23f);
                    points[i]=Vector2.Lerp(points[i],rest,dt*5);
                }
            }
            restartScale=Mathf.Lerp(restartScale,resetId!=0&&resetHover?.91f:resetHover?1.08f:1,dt*18);
            restart.localScale=Vector3.one*restartScale;
            for(int i=0;i<2;i++)grip[i]=Mathf.Lerp(grip[i],owners[i]!=0?1:0,dt*19);
            Pose();
        }

        void Pose()
        {
            var span=points[1]-points[0];
            var center=(points[0]+points[1])*.5f;
            float angle=Mathf.Atan2(span.y,span.x)*Mathf.Rad2Deg;
            butterfly.localPosition=new Vector3(center.x,center.y,-.1f);
            butterfly.localEulerAngles=new Vector3(0,0,angle);
            float length=span.magnitude*.5f;
            float beat=Mathf.Sin(clock*4.2f);
            float taper=Mathf.Clamp(.84f+length*.09f,.86f,1.1f);
            body.localScale=Vector3.one*(taper+.015f*beat);
            for(int i=0;i<2;i++){
                float sign=i==0?-1:1;
                wings[i].localScale=new Vector3(sign*length/1.62f,taper*(1+.035f*beat),1);
                tips[i].localPosition=new Vector3(points[i].x,points[i].y,-.22f);
                tips[i].localScale=Vector3.one*(1+.16f*grip[i]+.04f*beat);
                bool near=!Complete&&Vector2.Distance(points[i],goals[i])<radius;
                rings[i].SetActive(near||waiting);
                flowers[i].localScale=Vector3.one*(.99f+.06f*beat+(near?.12f:0)+Progress*.13f);
                flowers[i].localEulerAngles=new Vector3(0,0,sign*clock*14);
                for(int k=0;k<4;k++){
                    var guide=guides[i*4+k];
                    guide.gameObject.SetActive(!Complete&&!waiting&&!near&&Vector2.Distance(points[i],goals[i])>1.16f);
                    var p=Vector2.Lerp(points[i],goals[i],.25f+.137f*k);
                    guide.localPosition=new Vector3(p.x,p.y,-.18f);
                    guide.localScale=Vector3.one*(.85f+.28f*Mathf.Sin(5*clock-k));
                }
            }
            for(int k=0;k<stars.Length;k++){
                float pulse=Mathf.Sin(clock*(1.55f+.13f*k)+k*3.6f);
                stars[k].localScale=Vector3.one*(.77f+.43f*pulse);
            }
            float t=transition/.66f;
            for(int k=0;k<pollen.Length;k++){
                var star=pollen[k];
                star.gameObject.SetActive(waiting&&t<1);
                if(!waiting)continue;
                float a=k*2.4f;
                var p=goals[k%2]+new Vector2(Mathf.Cos(a),Mathf.Sin(a))*((.58f+.25f*(k%3))*Mathf.Sqrt(t));
                star.localPosition=new Vector3(p.x,p.y+t*.28f,-.28f);
                star.localScale=Vector3.one*(1-t);
            }
        }
    }
}
