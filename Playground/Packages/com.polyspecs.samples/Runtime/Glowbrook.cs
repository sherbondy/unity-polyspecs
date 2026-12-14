using UnityEngine;
using UnityEngine.AI;
using UnityEngine.UI;

namespace PolySpecs.Arcade
{
    /// <summary>Guide a pond frog to three fireflies and home across alternating drawbridges.</summary>
    public sealed class Glowbrook : MonoBehaviour
    {
        public NavMeshData floor;
        public NavMeshAgent frog;
        public Transform board, body;
        public Transform[] stops, insects, bridges;
        public GlowStop[] keys;
        public Text prompt, score, resetLabel;
        public Button swap, reset;
        public LineRenderer trail;
        public int gathered, at, destination, moves, blocked, preview;
        public bool travelling, east, won;
        NavMeshDataInstance surface;
        NavMeshLinkInstance westLink, eastLink;
        NavMeshPath route;
        float age, hop, hint, leftAngle, rightAngle, missing;

        void OnEnable()
        {
            surface=NavMesh.AddNavMeshData(floor,board.position,board.rotation);
            westLink=Bridge(-2.7f,1.8f);
            eastLink=Bridge(2.7f,-1.8f);
            route=new NavMeshPath();
            swap.onClick.AddListener(SwitchBridges);
            reset.onClick.AddListener(Restart);
            frog.enabled=true;
            Restart();
        }
        void OnDisable()
        {
            swap.onClick.RemoveListener(SwitchBridges);
            reset.onClick.RemoveListener(Restart);
            frog.enabled=false;
            if(westLink.valid)westLink.Remove();
            if(eastLink.valid)eastLink.Remove();
            if(surface.valid)surface.Remove();
        }
        NavMeshLinkInstance Bridge(float x,float z)
        {
            var span=new NavMeshLinkData{
                startPosition=new Vector3(x-1.44f,.06f,z),endPosition=new Vector3(x+1.44f,.06f,z),
                bidirectional=true,width=1.16f,agentTypeID=frog.agentTypeID,area=2,costModifier=1
            };
            return NavMesh.AddLink(span,board.position,board.rotation);
        }
        public void Restart()
        {
            east=won=travelling=false;
            gathered=at=destination=moves=blocked=0;
            preview=-1;age=hop=hint=0;
            leftAngle=0;rightAngle=64;
            if(frog.isOnNavMesh)frog.ResetPath();
            frog.Warp(stops[0].position);
            for(int i=0;i<insects.Length;i++)insects[i].gameObject.SetActive(true);
            swap.interactable=true;
            resetLabel.text="Reset";
            score.text="0 / 3";
            ApplyBridges();
            DrawBridges(1);
            prompt.text="Choose a firefly to start";
        }
        void ApplyBridges()
        {
            NavMesh.SetLinkActive(westLink,!east);
            NavMesh.SetLinkActive(eastLink,east);
            preview=-1;
            trail.positionCount=0;
        }
        public void SwitchBridges()
        {
            if(travelling||won)return;
            east=!east;
            ApplyBridges();
            prompt.text=east?"Right bridge open":"Left bridge open";
            hint=1.1f;
        }
        void DrawBridges(float dt)
        {
            leftAngle=Mathf.MoveTowards(leftAngle,east?64:0,dt*230);
            rightAngle=Mathf.MoveTowards(rightAngle,east?0:64,dt*230);
            bridges[0].localRotation=Quaternion.Euler(0,0,leftAngle);
            bridges[1].localRotation=Quaternion.Euler(0,0,rightAngle);
        }
        bool Plan(int target)
        {
            if(!frog.isOnNavMesh||!frog.CalculatePath(stops[target].position,route)||
                route.status!=NavMeshPathStatus.PathComplete){
                trail.positionCount=0;
                return false;
            }
            var corners=route.corners;
            trail.positionCount=corners.Length;
            for(int i=0;i<corners.Length;i++)trail.SetPosition(i,corners[i]+board.up*.12f);
            return corners.Length>1;
        }
        void Help(int index)
        {
            int here=at<2?0:at-1,there=index<2?0:index-1;
            if(Mathf.Abs(here-there)>1)prompt.text="Visit the middle island first";
            else prompt.text="Swap bridges to open the way";
        }
        public void Preview(int index)
        {
            if(travelling||won||at==index)return;
            preview=index;
            if(!Plan(index))Help(index);
            else prompt.text=index==0?"Go home":insects[index-1].gameObject.activeSelf?"Catch this firefly":"Return to this lily";
        }
        public void Leave(int index)
        {
            if(preview!=index)return;
            preview=-1;trail.positionCount=0;
            if(hint<=0)Guide();
        }
        public void Travel(int index)
        {
            if(travelling||won||at==index)return;
            preview=-1;
            if(!Plan(index)||!frog.SetPath(route)){
                blocked++;
                Help(index);
                hint=2.4f;
                return;
            }
            destination=index;moves++;
            travelling=true;hint=missing=0;
            swap.interactable=false;
            prompt.text="Following the glow";
        }
        void Guide()
        {
            if(won)prompt.text="Pond alight in "+moves+" moves!";
            else if(gathered==3)prompt.text=at==3?"Head back to the middle lily":"Bring the light home";
            else if(at==1)prompt.text="Cross to the middle lily";
            else if(at==2&&!east&&insects[2].gameObject.activeSelf)prompt.text="Swap bridges to reach the far lily";
            else prompt.text="Choose a glowing lily";
        }
        void Arrive()
        {
            at=destination;travelling=false;trail.positionCount=0;
            if(at!=0&&insects[at-1].gameObject.activeSelf){
                insects[at-1].gameObject.SetActive(false);
                gathered++;
                score.text=gathered+" / 3";
            }
            won=at==0&&gathered==3;
            if(won)resetLabel.text="Again";
            swap.interactable=!won;
            Guide();
        }
        void Update()
        {
            float dt=Time.deltaTime;
            age+=dt;
            if(hint>0){
                hint-=dt;
                if(hint<=0&&preview<0)Guide();
            }
            DrawBridges(dt);
            for(int i=0;i<insects.Length;i++){
                var t=insects[i];
                if(!t.gameObject.activeSelf)continue;
                float a=age*3+i*2.5f;
                t.localPosition=new Vector3(Mathf.Sin(a*.6f)*.14f,1.03f+.13f*Mathf.Sin(a),.25f);
                t.localRotation=Quaternion.Euler(0,Mathf.Cos(a)*13,Mathf.Sin(a)*9);
            }
            if(travelling&&!frog.pathPending){
                if(!frog.isOnOffMeshLink&&Vector3.Distance(frog.transform.position,stops[destination].position)<.18f&&
                    (!frog.hasPath||frog.remainingDistance<.1f))Arrive();
                // A link landing may briefly expose no corridor before
                // Unity resumes following the rest of the route.
                missing=frog.hasPath||frog.isOnOffMeshLink?0:missing+dt;
                if(missing>.25f&&travelling){
                    travelling=false;swap.interactable=true;trail.positionCount=0;
                    prompt.text="Choose the lily again";
                }
            }
            hop=travelling?hop+dt*13:0;
            float lift=travelling?Mathf.Abs(Mathf.Sin(hop))*.24f:won?.23f*Mathf.Abs(Mathf.Sin(age*5)):.035f*Mathf.Sin(age*3);
            body.localPosition=new Vector3(0,lift,0);
            body.localScale=new Vector3(1-lift*.32f,1+lift*.55f,1-lift*.32f);
            body.localRotation=Quaternion.Euler(0,travelling?-Mathf.Clamp(frog.velocity.x*6,-24,24):0,0);
        }
    }
}
