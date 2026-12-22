using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;

// Open a virtual roster, change a visible entry, select off-screen
// players, scroll across recycled rows and return with a smaller roster.
public sealed class TeamListTrial : HallTrial
{
    public UIDocument screen;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var panel=ScriptableObject.CreateInstance<PanelSettings>();
        panel.scaleMode=PanelScaleMode.ConstantPixelSize;
        panel.referenceResolution=new Vector2Int(960,540);
        UnityEditor.AssetDatabase.CreateAsset(panel,assets+"/Panel.asset");
        gameObject.SetActive(false);
        screen=gameObject.AddComponent<UIDocument>();
        screen.panelSettings=panel;
        gameObject.SetActive(true);
    }
#endif
    static void Pin(VisualElement e,int x,int y,int w,int h){
        e.style.position=Position.Absolute;
        e.style.left=x;e.style.top=y;e.style.width=w;e.style.height=h;
    }

    readonly List<string> players=new List<string>();
    ListView list;
    int ticks,selected,last,sources,created,bound,unbound,released;
    VisualElement Create(){
        created++;
        var label=new Label();
        label.style.height=32;
        label.style.paddingLeft=4;label.style.paddingRight=4;
        label.style.paddingTop=2;label.style.paddingBottom=2;
        label.style.borderBottomWidth=1;
        label.style.borderBottomColor=Color.gray;
        return label;
    }
    void Bind(VisualElement item,int i){
        ((Label)item).text=players[i];
        item.EnableInClassList("even",(i&1)==0);
        bound++;
    }
    void Unbind(VisualElement item,int i){
        ((Label)item).text="";
        unbound++;
    }
    void DestroyRow(VisualElement item){released++;}
    void Selected(IEnumerable<int> items){
        selected++;last=0;
        foreach(int i in items)last=last*100+i+1;
    }
    void Source(){sources++;}
    void Build(){
        for(int i=0;i<48;i++)players.Add("Pilot "+i);
        list=new ListView{name="Roster"};
        Pin(list,22,18,270,132);
        list.selectionType=SelectionType.Multiple;
        list.virtualizationMethod=CollectionVirtualizationMethod.FixedHeight;
        list.fixedItemHeight=32;
        list.showBorder=false;
        list.showAlternatingRowBackgrounds=AlternatingRowBackground.ContentOnly;
        list.makeItem=Create;
        list.bindItem=Bind;
        list.unbindItem=Unbind;
        list.destroyItem=DestroyRow;
        list.selectedIndicesChanged+=Selected;
        list.itemsSourceChanged+=Source;
        list.itemsSource=players;
        screen.rootVisualElement.Add(list);
    }
    void Read(int visible){
        var root=list.GetRootElementForIndex(visible);
        Check(root!=null);
        var label=root as Label;
        if(label==null)label=root.Q<Label>();
        Check(label!=null&&label.text==players[visible]);
        Check(label.ClassListContains("even")==((visible&1)==0));
        Add(label.text.Length);Add(visible);
        Add(list.selectedIndex);Add(list.itemsSource.Count);Add(list.fixedItemHeight);
        Add(selected);Add(last);Add(sources);
        int code=0,n=0;
        foreach(int i in list.selectedIndices){code=code*100+i+1;n++;}
        Add(n);Add(code);
        int letters=0;
        foreach(object item in list.selectedItems)letters+=((string)item).Length;
        Add(letters);Add(list.selectedItem==null?0:((string)list.selectedItem).Length);
        Add(list.virtualizationMethod==CollectionVirtualizationMethod.FixedHeight);
        Add(list.selectionType==SelectionType.Multiple);
        Add(created>0&&created<24);Add(bound>0);
        Check(created<24);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(ticks++==0){Build();return;}
            if(ticks%5!=0)return;
            switch(phase){
                case 0:
                    Read(0);
                    players[0]="Captain";
                    list.RefreshItem(0);
                    list.SetSelection(new[]{2,7,34});
                    break;
                case 1:
                    Read(0);
                    list.SetSelectionWithoutNotify(new[]{1,3,45});
                    list.ScrollToItem(45);
                    break;
                case 2:
                    Read(45);
                    Check(unbound>0);
                    list.selectedIndex=39;
                    players[39]="Rookie";
                    list.ScrollToItem(39);
                    list.RefreshItems();
                    break;
                case 3:
                    Read(39);
                    list.selectionType=SelectionType.Single;
                    list.ClearSelection();
                    list.ScrollToItem(0);
                    break;
                case 4:
                    Read(0);
                    list.selectedIndicesChanged-=Selected;
                    list.selectedIndex=1;
                    list.itemsSourceChanged-=Source;
                    players.RemoveRange(3,players.Count-3);
                    list.Rebuild();
                    break;
                case 5:
                    Read(1);
                    Check(released>0&&unbound>0);
                    Add(list.GetRootElementForIndex(39)==null);
                    Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
