using UnityEngine;
using UnityEngine.AI;

namespace PolySpecs.Measurements
{
    // Run this component unchanged in Unity Play Mode and in Lens Studio.
    public sealed class CrossingProbe : MonoBehaviour
    {
        public NavMeshAgent east, west;
        public NavMeshObstacle gate;
        public float spacing=20,swerve,detour,elapsed;
        public int stage;
        public bool accepted,blocked,opened,carved,bypassed;
        static readonly Vector3 Start=new Vector3(-4,0,0), End=new Vector3(4,0,0);
        static bool Arrived(NavMeshAgent runner,Vector3 goal)
        {
            var delta=runner.transform.position-goal;
            delta.y=0;
            return !runner.pathPending&&runner.velocity.sqrMagnitude<.01f&&delta.sqrMagnitude<.03f;
        }
        void Update()
        {
            elapsed+=Time.deltaTime;
            if(stage==0){
                if(!east.isOnNavMesh||!west.isOnNavMesh)return;
                accepted=east.SetDestination(End)&&west.SetDestination(Start);
                stage=1;
            }else if(stage==1){
                spacing=Mathf.Min(spacing,Vector3.Distance(east.transform.position,west.transform.position));
                swerve=Mathf.Max(swerve,Mathf.Abs(east.transform.position.z));
                if(!Arrived(east,End)||!Arrived(west,Start))return;
                west.enabled=false;
                gate.transform.position=Vector3.zero;
                stage=2;elapsed=0;
            }else if(stage==2&&elapsed>.45f){
                blocked=NavMesh.Raycast(Start,End,out var hit,NavMesh.AllAreas);
                carved=!NavMesh.SamplePosition(Vector3.zero,out var center,.3f,NavMesh.AllAreas);
                var path=new NavMeshPath();
                bypassed=east.CalculatePath(Start,path)&&path.status==NavMeshPathStatus.PathComplete&&
                    path.corners.Length>=3&&east.SetPath(path);
                stage=3;
            }else if(stage==3){
                detour=Mathf.Max(detour,Mathf.Abs(east.transform.position.z));
                if(!Arrived(east,Start))return;
                gate.carving=false;
                stage=4;elapsed=0;
            }else if(stage==4&&elapsed>.3f){
                opened=!NavMesh.Raycast(Start,End,out var hit,NavMesh.AllAreas);
                stage=5;
            }
        }
    }
}
