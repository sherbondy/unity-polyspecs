using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Arcade
{
    /// <summary>Read each waybill and set the route, altitude and lamps on an ordinary world-space Canvas.</summary>
    public sealed class CloudPost : MonoBehaviour
    {
        public Dropdown route;
        public Slider level;
        public Toggle lights;
        public Button send;
        public Text title,request,indicator,number,status,lamps,sendText;
        public Image[] stamps;
        public Transform ship,propeller,parcel,clouds;
        public GameObject lampsOn;
        public AudioSource speaker;
        public AudioClip selectTone,wrongTone,departure,fanfare;
        public int[] routes={1,0,2,1},levels={6,3,8,5};
        public bool[] night={true,false,true,false};
        public string[] names={"Cove","Dune","Peak"};
        public Color ink,pearl,amber,coral,sea;
        public int delivered,mistakes;
        public bool complete,inFlight;
        float progress,feedback,shake,clock;
        void OnEnable()
        {
            level.onValueChanged.AddListener(Level);
            lights.onValueChanged.AddListener(Lamps);
            route.onValueChanged.AddListener(Route);
        }
        void OnDisable()
        {
            level.onValueChanged.RemoveListener(Level);
            lights.onValueChanged.RemoveListener(Lamps);
            route.onValueChanged.RemoveListener(Route);
        }
        void Start()=>Restart();
        void Restart()
        {
            complete=false;delivered=0;mistakes=0;shake=0;progress=0;
            route.SetValueWithoutNotify(0);level.SetValueWithoutNotify(2);lights.SetIsOnWithoutNotify(false);
            Controls(true);ShowWaybill();Refresh();
        }
        void Controls(bool allow)
        {
            route.interactable=allow;level.interactable=allow;lights.interactable=allow;send.interactable=allow;
        }
        void ShowWaybill()
        {
            title.text="C L O U D   P O S T";
            indicator.text=delivered+" / 4";
            for(int i=0;i<stamps.Length;i++)stamps[i].color=i<delivered?sea:pearl;
            request.text=names[routes[delivered]]+"   /   Level "+levels[delivered]+"   /   Lamps "+(night[delivered]?"on":"off");
            status.text="Match the waybill";status.color=pearl;
            sendText.text="Dispatch";
        }
        void Refresh()
        {
            number.text="Level  "+(int)level.value;
            lamps.text=lights.isOn?"Lamps on":"Lamps off";
            lampsOn.SetActive(lights.isOn);
            if(!inFlight&&!complete)
            {
                bool ready=route.value==routes[delivered]&&(int)level.value==levels[delivered]&&lights.isOn==night[delivered];
                status.text=ready?"Ready for takeoff":"Match the waybill";
                status.color=ready?sea:pearl;
            }
        }
        void Level(float value){Refresh();speaker.PlayOneShot(selectTone,.35f);}
        void Lamps(bool on){Refresh();speaker.PlayOneShot(selectTone,.7f);}
        void Route(int id){Refresh();speaker.PlayOneShot(selectTone,.7f);}
        /// <summary>Persistent Button.onClick handler for checking and dispatching the current parcel.</summary>
        public void Dispatch()
        {
            if(inFlight)return;
            if(complete){Restart();return;}
            if(route.value!=routes[delivered]||(int)level.value!=levels[delivered]||lights.isOn!=night[delivered])
            {
                mistakes++;shake=1;feedback=1.1f;speaker.PlayOneShot(wrongTone);
                status.text=route.value!=routes[delivered]?"Check the destination":
                    (int)level.value!=levels[delivered]?"Adjust the level":"Check the lamps";
                status.color=coral;return;
            }
            inFlight=true;progress=0;feedback=0;Controls(false);
            status.text="En route to "+names[route.value];status.color=amber;
            sendText.text="Flying";speaker.PlayOneShot(departure);
        }
        void Land()
        {
            inFlight=false;progress=0;delivered++;
            if(delivered<routes.Length)
            {
                Controls(true);ShowWaybill();Refresh();return;
            }
            complete=true;send.interactable=true;
            stamps[3].color=sea;indicator.text="4 / 4";
            status.text=mistakes==0?"Perfect route":"All mail delivered";
            status.color=sea;request.text="Four deliveries   /   "+mistakes+" corrections";
            title.text="D E L I V E R E D";sendText.text="Play again";
            speaker.PlayOneShot(fanfare);
        }
        void Update()
        {
            float dt=Time.deltaTime;clock+=dt;
            shake=Mathf.Max(0,shake-3*dt);
            if(feedback>0){feedback-=dt;if(feedback<=0)Refresh();}
            float x=0,y=0,bank=0;
            if(inFlight){
                progress+=dt*.67f;
                if(progress>=1)Land();
                else
                {
                    float phase=progress<.5f?progress*2:progress*2-2;
                    x=phase*phase*Mathf.Sign(phase)*1.36f;
                    y=Mathf.Abs(phase)*.15f;
                    bank=phase*14;
                }
            }
            ship.localPosition=new Vector3(x+.018f*shake*Mathf.Sin(55*clock),.292f+y+.012f*Mathf.Sin(clock*2.3f)+.007f*(level.value-5),0);
            ship.localEulerAngles=new Vector3(6*Mathf.Sin(clock*.8f),-15+6*Mathf.Cos(clock*.84f),bank+2*Mathf.Sin(clock*1.8f));
            parcel.localEulerAngles=new Vector3(0,0,Mathf.Sin(clock*3)*5-bank*.42f);
            propeller.Rotate(Vector3.right,dt*(inFlight?900:200));
            clouds.localPosition=new Vector3(Mathf.Sin(clock*.63f)*.04f,.28f,.17f);
        }
    }
}
