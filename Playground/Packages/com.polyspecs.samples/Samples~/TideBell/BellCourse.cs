using UnityEngine;

namespace PolySpecs.Arcade.TideBell
{
    // All boat positions are in metres relative to the tabletop. The same
    // course runs on a measured plane or the fixed practice board.
    public sealed class BellCourse : MonoBehaviour
    {
        public Transform boat, cursor, beacon;
        public Transform[] bells, wake;
        public GameObject[] rings;
        public AudioSource sound;
        public AudioClip[] chimes;
        public int lit;
        public int rounds;
        public bool Finished=>lit==bells.Length;

        const float Radius=.168f;
        Vector3 destination;
        float flash;
        bool sailing;

        public void Begin()
        {
            lit=0;
            flash=0;
            destination=new Vector3(0,0,-.105f);
            boat.localPosition=destination;
            boat.localRotation=Quaternion.identity;
            foreach(var ring in rings)ring.SetActive(false);
            beacon.gameObject.SetActive(true);
            beacon.localPosition=bells[0].localPosition;
            cursor.gameObject.SetActive(false);
            foreach(var mark in wake)mark.gameObject.SetActive(false);
            sailing=false;
        }

        public bool Point(Ray ray,out Vector3 local)
        {
            local=default;
            var surface=new Plane(transform.up,transform.position);
            if(!surface.Raycast(ray,out float distance)||distance<=0)return false;
            local=transform.InverseTransformPoint(ray.GetPoint(distance));
            local.y=0;
            return local.sqrMagnitude<=Radius*Radius;
        }

        public void Sail(bool over,Vector3 point,bool pressed,float seconds)
        {
            float wave=Time.time*3;
            flash=Mathf.MoveTowards(flash,0,seconds*2);
            cursor.gameObject.SetActive(over&&!Finished);
            if(over)
            {
                cursor.localPosition=point;
                cursor.localScale=Vector3.one*(pressed ? .75f:1+.08f*Mathf.Sin(wave));
            }
            if(!Finished&&over&&pressed)
            {
                destination=point;
                sailing=true;
            }
            var old=boat.localPosition;
            var step=Vector3.MoveTowards(old,destination,Mathf.Min(.02f,seconds*.19f));
            var delta=step-old;
            bool moving=delta.sqrMagnitude>.0000000001f;
            if(moving)boat.localRotation=Quaternion.LookRotation(delta,Vector3.up);
            boat.localPosition=step;
            for(int i=0;i<wake.Length;i++)
            {
                var mark=wake[i];
                mark.gameObject.SetActive(moving);
                if(moving)mark.localPosition=step-(boat.localRotation*Vector3.forward)*(.026f+i*.009f);
            }
            if(!Finished&&sailing&&(step-bells[lit].localPosition).sqrMagnitude<.00085f)
            {
                rings[lit].SetActive(true);
                if(sound&&chimes[lit])sound.PlayOneShot(chimes[lit]);
                lit++;
                flash=1;
                if(Finished)
                {
                    rounds++;
                    destination=step;
                    sailing=false;
                    beacon.gameObject.SetActive(false);
                }
            }
            if(!Finished)
            {
                beacon.localPosition=bells[lit].localPosition+Vector3.up*(.006f+.004f*Mathf.Sin(wave));
                beacon.localRotation=Quaternion.Euler(0,wave*28,0);
                beacon.localScale=Vector3.one*(1+.22f*flash);
            }
            for(int i=0;i<lit;i++)
                rings[i].transform.localScale=Vector3.one*(1+(Finished ? .09f*Mathf.Sin(wave+i):flash*.22f));
        }
    }
}
