using UnityEngine;

namespace PolySpecs.Arcade.TideBell
{
    // This component knows nothing about the tracking provider. A separate
    // TableAnchor can supply a world pose and suspend play on tracking loss.
    public sealed class TideBell : MonoBehaviour
    {
        public Camera eye;
        public Transform space;
        public BellCourse course;
        public TextMesh heading, caption;
        public bool practice;
        public bool mounted, mayMove, pressed, held, moveRequested;
        [System.NonSerialized] public Ray aim;

        Helm helm;
        bool release, outside;
        float hold;
        string note;

        void OnEnable()
        {
            helm=new Helm();
            release=true;
            outside=false;
            hold=0;
        }

        void OnDisable()
        {
            helm.Release();
        }

        void Start()
        {
            if(practice)
            {
                course.Begin();
                ShowBoard(new Pose(course.transform.position,course.transform.rotation),"Practice");
            }
            else WaitForTable("Look at a clear tabletop",false);
        }

        void SetTitle(string title,string line)
        {
            if(heading.text!=title)heading.text=title;
            if(caption.text!=line)caption.text=line;
        }

        public void WaitForTable(string line,bool allowMove)
        {
            mounted=false;
            mayMove=allowMove;
            course.gameObject.SetActive(false);
            if(!outside)SetTitle("TIDE  BELL",line);
        }

        public void ShowBoard(Pose pose,string label)
        {
            if(!mounted)release=true;
            note=label;
            mounted=true;
            mayMove=!practice;
            course.transform.SetPositionAndRotation(pose.position,pose.rotation);
            course.gameObject.SetActive(true);
        }

        void Update()
        {
            bool previous=held;
            held=helm.Read(eye,space,out aim);
            if(!held)release=false;
            pressed=held&&!previous&&!release;
            moveRequested=false;
            var point=Vector3.zero;
            bool over=mounted&&course.Point(aim,out point);
            if(!held||!mayMove)
            {
                outside=false;
                hold=0;
            }
            else if(pressed&&!over)outside=true;
            if(outside)
            {
                hold+=Time.unscaledDeltaTime;
                SetTitle("MOVE  TABLE",hold<.85f?"Keep holding to clear the saved spot":"Release to cancel");
                if(hold>=1.6f)
                {
                    moveRequested=true;
                    release=true;
                    outside=false;
                    hold=0;
                }
                return;
            }
            if(!mounted)return;
            if(pressed&&over&&course.Finished)
            {
                course.Begin();
                release=true;
            }
            course.Sail(over,point,held&&!release,Time.deltaTime);
            string title=course.Finished?"HARBOR  LIT":"TIDE  BELL     "+course.lit+" / 3";
            SetTitle(title,course.Finished?"Pinch the water to sail again":
                (held&&over?"Steer to the gold bell":"Pinch and steer the boat")+"     /     "+note);
        }
    }
}
