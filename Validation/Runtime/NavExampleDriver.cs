using UnityEngine;
using UnityEngine.AI;
using UnityEngine.Playables;

namespace PolySpecs.Measurements
{
    // Selection, custom link traversal, the moving surface and Timeline
    // destination are driven by the pinned components. Only observe them here.
    public sealed class NavExampleDriver : MonoBehaviour
    {
        public PlayableDirector timeline;
        public NavMeshAgent click, guest, roaming;
        public NavMeshPrefabInstance island;
        public int phase;
        public float elapsed, peakHeight;
        public bool destination, crossing, crossed, moved, disabled, reloaded, arrived, responded, wander;
        public void Start()
        {
            timeline.Play();
            timeline.time=.5;
            timeline.Evaluate();
        }

        bool Floor(float x)
        {
            return NavMesh.SamplePosition(new Vector3(x,0,0),out var hit,.3f,NavMesh.AllAreas);
        }

        public void Update()
        {
            elapsed+=Time.deltaTime;
            peakHeight=Mathf.Max(peakHeight,click.transform.position.y);
            if(guest.isOnNavMesh&&guest.destination.x>5)destination=true;
            if(guest.transform.position.x>5.15f)responded=true;
            if(click.isOnOffMeshLink)crossing=true;
            if(crossing&&!click.isOnOffMeshLink&&click.transform.position.x>1)crossed=true;
            if(click.transform.position.x>4.25f&&!click.pathPending&&click.remainingDistance<.03f)arrived=true;
            if(!wander&&roaming.isOnNavMesh&&roaming.transform.position.x>-.35f)wander=true;
            if(phase==0&&arrived&&wander){
                roaming.enabled=false;
                island.transform.position=new Vector3(12,0,0);
                phase=1;
            }else if(phase==1&&Floor(12)&&!Floor(0)){
                moved=true;island.enabled=false;phase=2;
            }else if(phase==2&&!Floor(12)){
                disabled=true;island.enabled=true;phase=3;
            }else if(phase==3&&Floor(12)){
                reloaded=NavMeshPrefabInstance.trackedInstances.Count==1;
                phase=4;
            }
        }
    }
}
