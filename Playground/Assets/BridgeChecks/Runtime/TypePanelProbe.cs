using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class TypePanelProbe : MonoBehaviour
    {
        public Text heading,caption,counter,measure;
        public Font face;
        public Shadow shade,bar;
        public Outline stroke;
        public int checks;
        void Start()
        {
            heading.font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            if(heading.font==face&&heading.font.dynamic&&heading.font.lineHeight>0)checks++;
            heading.fontSize=36;
            heading.fontStyle=FontStyle.Bold;
            heading.alignment=TextAnchor.MiddleLeft;
            heading.horizontalOverflow=HorizontalWrapMode.Overflow;
            heading.verticalOverflow=VerticalWrapMode.Overflow;
            heading.text="Aurora ridge";
            if(heading.fontSize==36&&heading.alignment==TextAnchor.MiddleLeft&&heading.fontStyle==FontStyle.Bold)checks++;
            if(heading.preferredWidth>170&&heading.preferredHeight>30)checks++;
            caption.supportRichText=false;
            caption.font=face;
            caption.fontSize=18;
            caption.fontStyle=FontStyle.Italic;
            caption.text="North trail   /   2.4 km";
            if(caption.preferredWidth==LayoutUtility.GetPreferredWidth(caption.rectTransform))checks++;
            shade.effectColor=new Color(.03f,.09f,.17f,.82f);
            shade.effectDistance=new Vector2(2,-3);
            if(shade.effectDistance==new Vector2(2,-3)&&shade.effectColor.a>.8f)checks++;
            stroke.effectColor=Color.black;
            stroke.effectDistance=Vector2.one*1.5f;
            stroke.useGraphicAlpha=false;
            if(!stroke.useGraphicAlpha&&stroke.effectColor==Color.black&&stroke.effectDistance.x==1.5f)checks++;
            counter.resizeTextForBestFit=true;
            counter.resizeTextMinSize=12;
            counter.resizeTextMaxSize=28;
            counter.text="04 / 06";
            if(counter.resizeTextForBestFit&&counter.resizeTextMaxSize==28&&counter.resizeTextMinSize==12)checks++;
            bar.effectColor=new Color(.12f,.32f,1,.92f);
            bar.effectDistance=new Vector2(0,-5);
            if(bar.useGraphicAlpha&&bar.effectDistance.y==-5)checks++;
            measure.text="Testing a dynamic line break";
            measure.horizontalOverflow=HorizontalWrapMode.Wrap;
            float wrapped=measure.preferredHeight;
            measure.horizontalOverflow=HorizontalWrapMode.Overflow;
            if(wrapped>measure.preferredHeight)checks++;
        }
    }
}
