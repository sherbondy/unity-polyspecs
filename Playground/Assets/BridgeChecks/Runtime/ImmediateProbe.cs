using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class ImmediateProbe : MonoBehaviour
    {
        public int taps, changes, frames, selection;
        public bool show;
        public float level=.25f,vertical=1;
        public string title="Landing";
        public Rect last;
        public bool guiEnabled=true;
        GUIStyle caption;
        readonly string[] stations={"Dock","Beacon","Cove"};

        void OnGUI()=>DrawDeck();
        public void DrawDeck()
        {
            frames++;
            if(!guiEnabled)return;
            if(caption==null){
                caption=new GUIStyle(GUI.skin.label);
                caption.fontSize=28;caption.alignment=TextAnchor.MiddleCenter;
                caption.normal.textColor=new Color(.83f,.98f,.94f);
            }
            GUI.Box(new Rect(235,95,810,530),"");
            GUI.Label(new Rect(350,120,580,56),"HARBOR CONTROL",caption);
            GUI.changed=false;
            show=GUI.Toggle(new Rect(320,210,300,80),show,"Show route","button");
            if(GUI.Button(new Rect(660,210,300,80),"Signal"))taps++;
            level=GUI.HorizontalSlider(new Rect(320,320,620,44),level,0,1);
            vertical=GUI.VerticalSlider(new Rect(980,210,35,330),vertical,1,-1);
            selection=GUI.Toolbar(new Rect(320,405,620,60),selection,stations);
            if(GUI.changed)changes++;
            GUILayout.BeginArea(new Rect(320,500,620,96));
            GUILayout.BeginHorizontal();
            GUILayout.Label("Destination",GUILayout.Width(190),GUILayout.Height(56));
            GUI.SetNextControlName("Name");
            title=GUILayout.TextField(title,20,GUILayout.Width(420),GUILayout.Height(56));
            if(Event.current.type!=EventType.Layout&&Event.current.type!=EventType.Used)last=GUILayoutUtility.GetLastRect();
            GUILayout.EndHorizontal();
            GUILayout.EndArea();
        }
    }
}
