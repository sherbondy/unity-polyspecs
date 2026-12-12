using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Arcade
{
    /// <summary>Guide an illustrated reef fish to six pearls. Uses planar triggers, an atlas, XR rays and poke controls.</summary>
    [RequireComponent(typeof(Rigidbody2D))]
    public sealed class Tidepool : MonoBehaviour
    {
        public Rigidbody2D fish;
        public SpriteRenderer portrait;
        public Sprite[] strokes;
        public Collider2D[] pearls,jellies;
        public Transform[] bubbles,sparkles;
        public GameObject[] hearts;
        public XRSimpleInteractable pauseButton,resetButton;
        public SpriteRenderer marker;
        public TextMesh hint,counter,clock,pauseLabel;
        public AudioSource speaker;
        public AudioClip find,sting,complete,click;
        public Vector2 destination;
        public int score,lives;
        public float seconds,elapse;
        public bool started,paused,ended;
        public float speed=.48f;
        Vector2 start;
        float immunity,pulse,flash;
        Vector3 burst;
        int pointer=-1;
        int lastClock=-1;

        void OnEnable()
        {
            pauseButton.selectEntered.AddListener(PauseSelected);
            resetButton.selectEntered.AddListener(ResetSelected);
        }
        void OnDisable()
        {
            pauseButton.selectEntered.RemoveListener(PauseSelected);
            resetButton.selectEntered.RemoveListener(ResetSelected);
        }
        void Start(){start=fish.position;Home();}
        void PauseSelected(SelectEnterEventArgs args)=>TogglePause();
        void ResetSelected(SelectEnterEventArgs args){speaker.PlayOneShot(click);Home();}
        /// <summary>Return to the reef without starting the countdown.</summary>
        public void Home()
        {
            started=paused=ended=false;
            pulse=immunity=flash=elapse=0;
            pointer=-1;
            destination=start;fish.position=start;fish.linearVelocity=Vector2.zero;
            portrait.color=Color.white;portrait.flipX=false;
            marker.enabled=false;
            score=0;lives=hearts.Length;seconds=45;
            lastClock=-1;
            foreach(var pearl in pearls)pearl.gameObject.SetActive(true);
            foreach(var spark in sparkles)spark.gameObject.SetActive(false);
            Refresh();Pose();
        }
        /// <summary>Freeze only this game. XRI input continues to work while paused.</summary>
        public void TogglePause()
        {
            if(ended){Home();return;}
            paused=!paused;
            pointer=-1;
            fish.linearVelocity=Vector2.zero;
            speaker.PlayOneShot(click);
            Refresh();
        }
        /// <summary>Steer toward a world position on the XY reef, for hands, touch or automation.</summary>
        public void Swim(Vector2 point)
        {
            if(paused||ended||immunity>1.1f)return;
            if(Mathf.Abs(point.x)>.605f||point.y<-.365f||point.y>.37f)return;
            destination=new Vector2(Mathf.Clamp(point.x,-.51f,.51f),Mathf.Clamp(point.y,-.315f,.312f));
            marker.transform.position=new Vector3(destination.x,destination.y,-.015f);
            marker.enabled=true;
            if(!started){started=true;Refresh();}
        }
        void Read(SpatialSource source)
        {
            if(pointer!=-1&&pointer!=(int)source)return;
            var sample=SpatialInput.Get(source);
            if(!sample.Tracked||sample.Canceled||!sample.Held&&!sample.Down)
            {
                if(pointer==(int)source)pointer=-1;
                return;
            }
            if(pointer==-1&&!sample.Down)return;
            if(!sample.TryProject(Vector3.zero,Vector3.forward,out var hit))return;
            if(pointer==-1&&(hit.y<-.365f||hit.y>.37f||Mathf.Abs(hit.x)>.605f))return;
            pointer=(int)source;
            Swim(hit);
        }
        void FixedUpdate()
        {
            if(paused||!started||ended){fish.linearVelocity=Vector2.zero;return;}
            var delta=destination-fish.position;
            float step=Time.fixedDeltaTime;
            var velocity=Vector2.ClampMagnitude(delta*8,speed);
            fish.linearVelocity=Vector2.MoveTowards(fish.linearVelocity,velocity,step*3.2f);
            if(delta.sqrMagnitude<.00015f)marker.enabled=false;
        }
        void OnTriggerEnter2D(Collider2D other)
        {
            if(!started||ended||paused)return;
            for(int i=0;i<pearls.Length;i++)if(other==pearls[i]&&other.gameObject.activeSelf)
            {
                burst=other.transform.position;
                pulse=.5f;
                other.gameObject.SetActive(false);
                score++;
                speaker.PlayOneShot(score==pearls.Length?complete:find);
                if(score==pearls.Length)Finish();
                Refresh();return;
            }
            if(immunity>0)return;
            for(int i=0;i<jellies.Length;i++)if(other==jellies[i])
            {
                immunity=1.5f;flash=.5f;lives--;
                fish.linearVelocity=Vector2.zero;
                destination=start;fish.position=start;marker.enabled=false;
                speaker.PlayOneShot(sting);
                if(lives<=0)Finish();
                Refresh();return;
            }
        }
        void Finish()
        {
            ended=true;marker.enabled=false;pointer=-1;fish.linearVelocity=Vector2.zero;
            LensBridge.Send("tidepool.result",score.ToString());
        }
        void TimeLabel()
        {
            int remaining=Mathf.CeilToInt(seconds);
            if(lastClock==remaining)return;
            clock.text=remaining.ToString()+" s";
            lastClock=remaining;
        }
        void Refresh()
        {
            TimeLabel();
            for(int i=0;i<hearts.Length;i++)hearts[i].SetActive(i<lives);
            counter.text=score.ToString()+" / "+pearls.Length.ToString();
            pauseLabel.text=paused?"Resume":ended?"Again":"Pause";
            hint.text=paused?"Dive paused":ended?(score==pearls.Length?"All pearls found!":"Dive over"):
                flash>0?"Jelly sting!":started?"Collect pearls • avoid jellyfish":"Tap or pinch to swim";
        }
        void Pose()
        {
            portrait.sprite=strokes[(int)(elapse*8)%strokes.Length];
            var velocity=fish.linearVelocity;
            if(Mathf.Abs(velocity.x)>.02f)portrait.flipX=velocity.x<0;
            portrait.transform.localRotation=Quaternion.Euler(0,0,velocity.y*(portrait.flipX?-31f:31f)+3*Mathf.Sin(elapse*5));
            portrait.transform.localPosition=new Vector3(0,.004f*Mathf.Sin(elapse*5),-.035f);
            portrait.color=immunity>0&&Mathf.Sin(elapse*31)>0?new Color(1,.6f,.55f,.44f):Color.white;
            for(int i=0;i<jellies.Length;i++)
            {
                float t=elapse*1.35f+3.14f*i;
                jellies[i].transform.position=new Vector3((i==0?-.17f:.17f)+.028f*Mathf.Cos(t*.7f),
                    .147f*Mathf.Sin(t),-.006f);
                jellies[i].transform.localScale=Vector3.one*(.121f+.009f*Mathf.Cos(3*t));
            }
            for(int i=0;i<pearls.Length;i++){
                float phase=elapse*3+i*1.7f;
                pearls[i].transform.localRotation=Quaternion.Euler(0,0,8*Mathf.Sin(phase));
                pearls[i].transform.localScale=Vector3.one*(.098f+.008f*Mathf.Sin(phase));
            }
            for(int i=0;i<bubbles.Length;i++)
            {
                float t=i*.193f+elapse*(.069f+i*.002f);
                bubbles[i].localPosition=new Vector3(.51f*Mathf.Sin(17.42f*i)+.02f*Mathf.Sin(t*14),Mathf.Repeat(t,.68f)-.34f,.018f);
            }
            for(int i=0;i<sparkles.Length;i++){
                sparkles[i].gameObject.SetActive(pulse>0);
                if(pulse<=0)continue;
                float angle=i*(6.283185f/sparkles.Length)+elapse*2;
                sparkles[i].position=burst+new Vector3(Mathf.Cos(angle),Mathf.Sin(angle),-.2f)*(.14f-.19f*pulse);
                sparkles[i].localScale=Vector3.one*.065f*pulse;
            }
        }
        void Update()
        {
            if(paused||ended&&pulse<=0)return;
            float dt=Time.deltaTime;
            if(!ended){Read(SpatialSource.Left);Read(SpatialSource.Right);Read(SpatialSource.Touch);}
            if(started&&!ended)
            {
                seconds=Mathf.Max(0,seconds-dt);TimeLabel();
                if(seconds<=0){Finish();Refresh();}
            }
            elapse+=dt;
            if(flash>0){flash-=dt;if(flash<=0)Refresh();}
            immunity=Mathf.Max(0,immunity-dt);pulse=Mathf.Max(0,pulse-dt);
            Pose();
        }
    }
}
