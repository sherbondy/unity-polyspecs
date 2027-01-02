using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class JointerTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[9600];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public UIDocument board;
    public RenderTexture surface;
    TwoPaneSplitView pages;
    VisualElement body;
    HelpBox help;
    int presses;
    void Open() { presses++; }

    void Record()
    {
        Note(pages.hierarchy.childCount);
        Note(pages.childCount);
        Note(pages.fixedPaneIndex);
        Note(pages.fixedPaneInitialDimension);
        Note((int)pages.orientation);
        Note(pages.fixedPane == body);
        Note(pages.flexedPane == help);
        Note(pages.contentContainer == pages.hierarchy[0]);
        Note(body.layout);
        Note(help.layout);
        Note(presses);
        Note(help.text.Length);
        Note(help.buttonText.Length);
        Note(help.linkText.Length);
        Note(help.linkHref.Length);
        Note((int)help.messageType);
        Note(help.childCount);
        Note(help[0].childCount);
        Note(help[1].childCount);
        Note(help.Q<Button>(className:HelpBox.buttonUssClassName)!=null);
        Note(help.Q<Label>(className:HelpBox.linkUssClassName)!=null);
        Note(help.Q<VisualElement>(className:HelpBox.iconUssClassName)!=null);
        Note(body.resolvedStyle.display==DisplayStyle.None);
        Note(help.resolvedStyle.display==DisplayStyle.None);
    }

    void Update()
    {
        if (complete) return;
        switch(stage)
        {
            case 0:
                pages = new TwoPaneSplitView(1,144,TwoPaneSplitViewOrientation.Horizontal);
                pages.style.width = 426;
                pages.style.height = 192;
                body = new VisualElement();
                body.style.minWidth = 72;
                help = new HelpBox("Finding a station",HelpBoxMessageType.Info);
                help.buttonText = "Reset";
                help.onButtonClicked += Open;
                pages.Add(body);
                pages.Add(help);
                board.rootVisualElement.Add(pages);
                Check(pages.childCount==2,"Children");
                Note(pages.childCount);
                Note(pages.fixedPaneIndex);
                Note(pages.fixedPaneInitialDimension);
                Note(help.buttonText.Length);
                break;
            case 1:
                Record();
                help.messageType=HelpBoxMessageType.Warning;
                help.linkText="Details";
                help.linkHref="https://example.test/help";
                pages.CollapseChild(1);
                break;
            case 2:
                Record();
                pages.UnCollapse();
                help.messageType=HelpBoxMessageType.None;
                help.onButtonClicked -= Open;
                help.buttonText="";
                help.text="Hatch open";
                break;
            case 3:
                Record();
                help.onButtonClicked += Open;
                pages.fixedPaneIndex=0;
                pages.orientation=TwoPaneSplitViewOrientation.Vertical;
                pages.fixedPaneInitialDimension=88;
                break;
            case 4:
                Record();
                var button=help.Q<Button>(className:HelpBox.buttonUssClassName);
                Check(button!=null,"Missing action");
                using(var submit=NavigationSubmitEvent.GetPooled()) {
                    submit.target=button;
                    button.SendEvent(submit);
                }
                help.messageType=HelpBoxMessageType.Error;
                help.linkHref="";
                break;
            case 5:
                Record();
                help.linkText="";
                pages.orientation=TwoPaneSplitViewOrientation.Horizontal;
                body.style.minWidth=182;
                break;
            case 6:
                Record();
                pages.CollapseChild(0);
                break;
            case 7:
                Record();
                pages.UnCollapse();
                break;
            case 8:
                Record();
                Check(pages.fixedPane==body&&pages.flexedPane==help,"Roles");
                break;
        }
        End();
        complete=stage==sections.Length;
    }
}
