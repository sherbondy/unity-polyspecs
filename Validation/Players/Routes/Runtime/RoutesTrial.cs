#if UNITY_6000_7_OR_NEWER
using Unity.AI.Navigation.LowLevel;
using Unity.Collections;
using UnityEngine;
using UnityEngine.AI;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

// Drive the original scenes from resolved world targets. Keep NavMesh updates,
// steering, avoidance, sample callbacks and link traversal in the players.
[DefaultExecutionOrder(-30000)]
public sealed class RoutesTrial : MonoBehaviour
{
    public const int Frames=240;
    public const int Channels=17;
    public NavMeshAgent[] agents;
    public int sample;
    public string label;
    public int frame, size;
    public float[] values;
    Vector3[] starts, goals;
    Keyboard keyboard;
    Mouse mouse;

    void Awake()
    {
        Random.InitState(767);
        starts=new Vector3[agents.Length];
        goals=new Vector3[agents.Length];
        values=new float[2+31*(1+agents.Length*Channels)];
        values[size++]=agents.Length;
        values[size++]=sample;
        for (int i=0;i<agents.Length;i++)
            starts[i]=goals[i]=agents[i].transform.position;
    }

    void Start()
    {
        if (sample==2) keyboard=InputSystem.AddDevice<Keyboard>();
        if (sample==6) mouse=InputSystem.AddDevice<Mouse>();
    }

    void Update()
    {
        if (frame>=Frames) return;
        frame++;
        if (keyboard!=null && (frame==30||frame==31||frame==120||frame==121))
            InputSystem.QueueStateEvent(keyboard,frame==30||frame==120 ? new KeyboardState(Key.Space) : new KeyboardState());
        if (mouse!=null && (frame==30||frame==42||frame==136||frame==145))
            InputSystem.QueueStateEvent(mouse,new MouseState { buttons=(ushort)(frame==30 ? 1 : frame==136 ? 2 : 0) });
        if (frame!=12 && frame!=136) return;
        // The remaining three samples drive the destination in their own code.
        if (sample==6||sample>=8) return;
        for (int i=0;i<agents.Length;i++)
        {
            var a=agents[i];
            if (!a.isOnNavMesh) continue;
            Vector3 offset;
            switch (sample)
            {
                case 1: offset=new Vector3(0,0,-13);break;
                case 2: offset=new Vector3(-.42f,0,22.69f);break;
                case 3: offset=a.transform.right*4+a.transform.forward*2;break;
                case 4: offset=new Vector3(14,0,3);break;
                case 5: offset=new Vector3(12,0,-5);break;
                default: offset=new Vector3(8,0,7);break;
            }
            var target=starts[i]+(frame==12?offset:Vector3.zero);
            var filter=new NavMeshQueryFilter {agentTypeID=a.agentTypeID,areaMask=a.areaMask};
            if (NavMesh.SamplePosition(target,out var hit,6f,filter))
            {
                a.SetDestination(hit.position);
                goals[i]=hit.position;
            }
        }
    }

    void LateUpdate()
    {
        if (frame==1||frame%8==0 && frame<=Frames)
        {
            if (size==values.Length) return;
            values[size++]=frame;
            using var w=NavWorld.GetDefaultWorld();
            for (int i=0;i<agents.Length;i++)
            {
                var a=agents[i];
                bool active=a.isOnNavMesh;
                var p=a.transform.position;
                var goal=(sample==6||sample>=8)&&active&&a.hasPath?a.destination:goals[i];
                var ext=new Vector3(1.25f,4,1.25f);
                var start=w.MapLocation(p,ext,a.agentTypeID,a.areaMask);
                var end=w.MapLocation(goal,ext,a.agentTypeID,a.areaMask);
                int nodes=0,visits=0,status=-1;
                if (w.IsValid(start)&&w.IsValid(end))
                {
                    using var query=new NavQueryBuffer(w,Allocator.TempJob,1024);
                    var operation=w.BeginFindPath(query,start,end,a.areaMask);
                    int remaining=128;
                    while ((operation&NavQueryStatus.InProgress)!=0 && remaining-->0)
                    {
                        operation=w.ContinueFindPath(query,8,out int scanned);
                        visits+=scanned;
                    }
                    if ((operation&NavQueryStatus.Success)!=0)
                    {
                        var result=w.EndFindPath(query,out nodes);
                        if ((result&NavQueryStatus.Success)!=0)
                            status=(result&NavQueryStatus.PartialResult)!=0 ? 1 : 0;
                    }
                }
                values[size++]=p.x; values[size++]=p.y; values[size++]=p.z;
                values[size++]=goal.x; values[size++]=goal.y; values[size++]=goal.z;
                values[size++]=active?1:0;
                values[size++]=active&&a.hasPath?1:0;
                values[size++]=active&&a.pathPending?1:0;
                values[size++]=active&&a.isOnOffMeshLink?1:0;
                values[size++]=active?(int)a.pathStatus:-1;
                values[size++]=active?a.velocity.magnitude:0;
                values[size++]=w.IsValid(start)?w.GetAreaIndexForNode(start.node):-1;
                values[size++]=w.IsValid(end)?1:0;
                values[size++]=status;
                values[size++]=nodes;
                values[size++]=visits;
            }
        }
    }
}
#endif
