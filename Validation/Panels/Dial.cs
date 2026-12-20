using System;
using UnityEngine;
using UnityEngine.UIElements;

namespace Test.Panel {
    [UxmlElement]
    public partial class Dial : VisualElement {
        public int initialized,assigned,live;
        public Label readout;
        public Button button;
        int m_Value = 4;
        [UxmlAttribute("seed")]
        public int number {
            get=>m_Value;
            set{ assigned++;m_Value=value; Refresh(); }
        }
        public Dial(){
            initialized++;
            readout=new Label(){name="counter"};
            button=new Button(()=>number++) {text="More", name="plus"};
            Add(readout);Add(button);
            RegisterCallback<AttachToPanelEvent>(evt=>{ if(evt.target==this)live++; });
            RegisterCallback<DetachFromPanelEvent>(evt=>{ if(evt.target==this)live--; });
            Refresh();
        }
        protected virtual void Refresh(){readout.text=number.ToString();}
    }

    [UxmlElement]
    public partial class Level : Dial {
        public int prefixSet;
        string m_Title="L";
        [UxmlAttribute]
        public string prefix {
            get=>m_Title;
            set{ prefixSet++;m_Title=value;Refresh();}
        }
        public Level(){AddToClassList("meter");}
        protected override void Refresh(){readout.text=m_Title+number.ToString();}
    }
    [UxmlElement]
    public partial class Chip : Button{
        public int toggles;
        [UxmlAttribute]
        public bool active {get;set;}
        public Chip(){clicked+=()=>{toggles++;active=!active;};}
    }
    public enum OvenMode {Cool=10, Warm=25, Bake=150}
    [UxmlElement]
    public partial class HeatMeter : BaseField<int>{
        public int updates;
        public readonly Label line;
        public HeatMeter():this(new Label("Off")){}
        HeatMeter(Label input):base("Temperature",input){line=input;}
        [UxmlAttribute("heat")]
        public int heat {get=>value;set=>this.value=value;}
        public override void SetValueWithoutNotify(int next){
            updates++;
            base.SetValueWithoutNotify(Mathf.Clamp(next,0,450));
            line.text="Heat "+value;
        }
    }
}
