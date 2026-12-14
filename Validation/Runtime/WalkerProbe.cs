using UnityEngine;
using UnityEngine.AI;

namespace PolySpecs.Measurements
{
    // The driver uses only public NavMeshAgent properties. The fixture runs
    // at fixed rates offline and uses the actual frame time in Lens Studio.
    public sealed class WalkerProbe : MonoBehaviour
    {
        public NavMeshAgent walker;
        public bool requested;
        public int stage;
        public float[] row=new float[11];
        public Vector3 destination;
        public int updates;

        public void StartWalk()
        {
            requested=walker.SetDestination(destination);
            stage=1;
        }

        public void Observe()
        {
            row[0]=walker.transform.position.x;
            row[1]=walker.velocity.x;
            row[2]=walker.desiredVelocity.x;
            row[3]=walker.remainingDistance;
            row[4]=walker.hasPath?1:0;
            row[5]=walker.pathPending?1:0;
            row[6]=walker.isStopped?1:0;
            row[7]=(int)walker.pathStatus;
            row[8]=walker.steeringTarget.x;
            row[9]=walker.nextPosition.x;
            row[10]=walker.destination.x;
        }

        void Update()
        {
            if(stage==0)StartWalk();
            if(stage==1&&walker.transform.position.x>=2.999f&&!walker.hasPath&&walker.velocity.sqrMagnitude<.001f)
                stage=2;
            Observe();
            updates++;
        }
    }
}
