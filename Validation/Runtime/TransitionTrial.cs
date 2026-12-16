using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;

// Start with a visible cover, let it fade away, interrupt the return
// transition, then display it again. No timing or event injection.
public sealed class TransitionTrial : MonoBehaviour
{
    public int checks, firstFailure, runs, starts, cancels, ends, phase, visit, properties;
    public int[] history=new int[32];
    public float[] samples=new float[64];
    public int count;
    public bool complete;
    public StyleSheet sheet;
    public int opacityEnds, colorEnds;
    VisualElement card, chip;

    void Check(bool value)
    {
        checks++;
        if(!value && firstFailure==0)firstFailure=checks;
    }

    void Record(ITransitionEvent evt, int signal)
    {
        Check(evt.stylePropertyNames.Contains("opacity"));
        foreach(var property in evt.stylePropertyNames){
            Check(property=="opacity");
            properties++;
        }
        Check(evt.elapsedTime>=0);
        history[visit++]=signal;
        if(signal==1)runs++;
        if(signal==2)starts++;
        if(signal==3)cancels++;
        if(signal==4)ends++;
    }

    void Measure(float expected)
    {
        var value=card.style.opacity.value;
        Check(Mathf.Abs(value-expected)<.0001f);
        samples[count++]=value;
    }

    IEnumerator Drive()
    {
        yield return null;
        yield return null;
        Check(visit==0);
        Measure(1);
        Check(card.resolvedStyle.opacity==1);
        phase=1;
        card.style.opacity=0;
        Measure(0);
        while(ends==0)yield return null;
        Check(ends==1 && starts==1 && runs==1 && cancels==0);
        Check(card.resolvedStyle.opacity==0);
        phase=2;
        card.style.opacity=1;
        Measure(1);
        while(starts<2)yield return null;
        while(card.resolvedStyle.opacity<=0 && ends==1)yield return null;
        Check(card.resolvedStyle.opacity<1 && card.resolvedStyle.opacity>0);
        phase=3;
        card.style.opacity=0;
        Measure(0);
        while(ends<2)yield return null;
        Check(cancels==1 && ends==2);
        Check(card.resolvedStyle.opacity==0);
        phase=4;
        card.style.opacity=1;
        while(ends<3)yield return null;
        Check(card.resolvedStyle.opacity==1);
        Measure(1);
        Check(runs==4 && starts==4 && cancels==1 && ends==3);
        Check(properties==visit && visit==12);
        phase=5;
        Check(Mathf.Abs(chip.resolvedStyle.opacity-1)<.001f);
        Check(chip.resolvedStyle.backgroundColor.g>chip.resolvedStyle.backgroundColor.r);
        chip.AddToClassList("warning");
        while(opacityEnds==0||colorEnds==0)yield return null;
        Check(Mathf.Abs(chip.resolvedStyle.opacity-.5f)<.001f);
        Check(chip.resolvedStyle.backgroundColor.r>chip.resolvedStyle.backgroundColor.g);
        samples[count++]=chip.resolvedStyle.opacity;
        chip.AddToClassList("immediate");
        chip.RemoveFromClassList("warning");
        yield return null;
        yield return null;
        Check(Mathf.Abs(chip.resolvedStyle.opacity-1)<.001f);
        Check(opacityEnds==1&&colorEnds==1);
        samples[count++]=chip.resolvedStyle.opacity;
        samples[count++]=opacityEnds;
        samples[count++]=colorEnds;
        phase=6;
        for(int i=0;i<visit;i++)samples[count++]=history[i];
        complete=true;
    }

    void Start()
    {
        var root=GetComponent<UIDocument>().rootVisualElement;
        root.styleSheets.Add(sheet);
        chip=new VisualElement { name="Signal" };
        chip.AddToClassList("status-chip");
        root.Add(chip);
        chip.RegisterCallback<TransitionEndEvent>(evt=>{
            if(evt.stylePropertyNames.Contains("opacity"))opacityEnds++;
            if(evt.stylePropertyNames.Contains("background-color"))colorEnds++;
        });
        card=new VisualElement { name="Cover" };
        card.style.width=180;
        card.style.height=90;
        card.style.backgroundColor=new Color(.1f,.9f,.7f,1);
        card.style.transitionProperty=new List<StylePropertyName>{"opacity"};
        card.style.transitionDuration=new List<TimeValue>{TimeValue.Milliseconds(400)};
        card.style.transitionTimingFunction=new List<EasingFunction>{EasingMode.Linear};
        card.style.transitionDelay=new List<TimeValue>{TimeValue.Seconds(.04f)};
        card.style.opacity=0;
        root.Add(card);
        card.style.opacity=1;
        var duration=card.style.transitionDuration.value[0];
        Check(duration.unit==TimeUnit.Millisecond && duration.value==400);
        Check(card.style.transitionTimingFunction.value[0].mode==EasingMode.Linear);
        Check(card.style.transitionProperty.value[0].ToString()=="opacity");
        var opacity=new StylePropertyName("opacity");
        Check(!StylePropertyName.IsNullOrEmpty(opacity));
        Check(StylePropertyName.IsNullOrEmpty("unrecognized-property"));
        Check(opacity.GetHashCode()!=0 && opacity.Equals((StylePropertyName)"opacity"));
        var first=new StyleList<TimeValue>(new List<TimeValue>{TimeValue.Milliseconds(125),TimeValue.Seconds(.25f)});
        var other=new StyleList<TimeValue>(new List<TimeValue>{TimeValue.Milliseconds(125),TimeValue.Seconds(.25f)});
        Check(first==other && first.GetHashCode()==other.GetHashCode());
        other.keyword=StyleKeyword.Null;
        Check(first!=other && other.value==null);
        var anim=TimeValue.Milliseconds(1);
        anim.unit=TimeUnit.Second;
        anim.value=.5f;
        Check(anim==TimeValue.Seconds(.5f) && anim!=TimeValue.Milliseconds(.5f));
        card.RegisterCallback<TransitionRunEvent>(e=>Record(e,1));
        card.RegisterCallback<TransitionStartEvent>(e=>Record(e,2));
        card.RegisterCallback<TransitionCancelEvent>(e=>Record(e,3));
        card.RegisterCallback<TransitionEndEvent>(e=>Record(e,4));
        StartCoroutine(Drive());
    }
}
