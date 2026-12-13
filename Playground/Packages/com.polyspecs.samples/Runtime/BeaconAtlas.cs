using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Arcade
{
    /// <summary>Find a station on the chart and send its three-letter call sign to light a beacon.</summary>
    public sealed class BeaconAtlas : MonoBehaviour
    {
        public InputField entry;
        public ScrollRect chart;
        public Button send;
        public Text step, prompt, status, action;
        public Transform island, sweep;
        public GameObject[] markers, lights;
        public Image[] stamps;
        public string[] names={ "Cinder", "Delta", "Fern", "Halo", "Juniper", "Nimbus", "Opal", "Reef", "Summit" };
        public string[] codes={ "ASH", "RIV", "LEF", "ARC", "PNE", "SKY", "GEM", "BAY", "ICE" };
        public int[] stations={ 2, 7, 4 };
        public Color paper, active, warning, idle;
        public int linked, misses;
        public bool complete;
        float time;
        void OnEnable()
        {
            entry.onValueChanged.AddListener(Changed);
            entry.onSubmit.AddListener(Submit);
        }
        void OnDisable()
        {
            entry.onValueChanged.RemoveListener(Changed);
            entry.onSubmit.RemoveListener(Submit);
        }
        void Start()=>ResetAtlas();
        void Update()
        {
            time+=Time.deltaTime;
            island.localEulerAngles=new Vector3(-17,Mathf.Sin(time*.42f)*11,0);
            sweep.localEulerAngles=new Vector3(0,-time*65,0);
        }
        public void ResetAtlas()
        {
            linked=0;misses=0;complete=false;
            chart.StopMovement();chart.verticalNormalizedPosition=1;
            NextStation();
        }
        void NextStation()
        {
            entry.SetTextWithoutNotify("");
            entry.interactable=!complete;
            step.text=linked+" / "+stations.Length;
            for(int i=0;i<stamps.Length;i++){
                stamps[i].color=i<linked?active:idle;
                markers[i].SetActive(i==linked);
                lights[i].SetActive(i<linked);
            }
            prompt.text=complete?"All stations online":"Find   "+names[stations[linked]];
            status.text=complete?"The island is lit":"Scroll the chart. Tap a row or type its code.";
            status.color=paper;
            action.text=complete?"Replay":"Send";
            send.interactable=complete;
        }
        void Changed(string code)
        {
            if(complete)return;
            send.interactable=code.Length==3;
            status.text=send.interactable?"Send this code to the beacon":"Use three letters";
            status.color=paper;
        }
        // Persistent int argument on each ordinary uGUI row.
        public void Choose(int row)
        {
            if(!complete&&row>=0&&row<codes.Length)entry.text=codes[row];
        }
        void Submit(string code)
        {
            if(!complete&&code.Length==3)Transmit();
        }
        public void Transmit()
        {
            if(complete){ResetAtlas();return;}
            if(entry.text.ToUpper()!=codes[stations[linked]]){
                misses++;status.color=warning;status.text="Check the name on the chart";
                return;
            }
            linked++;complete=linked==stations.Length;
            NextStation();
        }
    }
}
