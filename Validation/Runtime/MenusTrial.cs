using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using Member=UnityEngine.UIElements.TreeViewItemData<string>;

// A standalone race table and crew roster, shared by the reference and the Lens.
public sealed class MenusTrial : MonoBehaviour {
    public UIDocument document;
    public int checks,stage;
    public bool complete;
    public int[] counts=new int[9];
    public int[] readings=new int[160];
    public int used;
    int step;
    MultiColumnListView results;
    MultiColumnTreeView crews;
    Label result;
    List<string> names;
    int[] times;
    int binds,unbound;
    void Save(int number){
        readings[used++]=number;
    }
    void Mark(){
        counts[stage++]=checks;
    }
    public string failure;
    void Check(string name,int n,int expected) { checks++;Save(n); if(n!=expected)failure+=(string.IsNullOrEmpty(failure)?"":"; ")+name+"="+n+" expected "+expected; }
    void Queries(){
        var r=new VisualElement{name="menu"};
        var box=new VisualElement{name="tray"}; box.AddToClassList("group");
        var inner=new VisualElement{name="nested"}; inner.AddToClassList("group");
        var x=new Label("First"){name="A"};x.AddToClassList("row");
        var y=new Label("Second"){name="B"};y.AddToClassList("row");y.AddToClassList("hot");
        var z=new Label("Third"){name="C"};z.AddToClassList("row");
        r.Add(box);box.Add(x);box.Add(inner);inner.Add(y); r.Add(z);
        var s=r.Query<Label>(className:"row").Build();
        Check("start",s.ToList().Count,3);
        var next=new Label("Last"){name="D"};next.AddToClassList("row");box.Add(next);
        Check("live",s.ToList().Count,4);
        Check("index",s.AtIndex(2)==next?1:0,1);
        Check("name",r.Query<Label>().Name("A").First()==x?1:0,1);
        Check("chained",r.Query().Class("group").Name("tray").Children<Label>(null,"row").ToList().Count,2);
        Check("nested",r.Query().Name("tray").Descendents<Label>(null,"row").ToList().Count,3);
        Check("deep",r.Query().Class("group").Descendents<Label>().Class("hot").ToList().Count,1);
        Check("type",r.Query().OfType<Label>().ToList().Count,4);
        Check("text",r.Query<Label>().Where(el=>el.text.Length>4).ToList().Count,3);
        Check("rebuild",s.RebuildOn(inner).First()==y?1:0,1);
        Check("same",s.Equals(s)?1:0,1);
        Check("active",r.Query<Label>().NotActive().NotHovered().NotFocused().NotChecked().ToList().Count,4);
        box.SetEnabled(false);
        Check("disabled",r.Query<Label>().NotEnabled().ToList().Count,3);
        Check("enabled",r.Query<Label>().Enabled().ToList().Count,1);
        y.visible=false;
        Check("invisible",r.Query<Label>().NotVisible().ToList().Count,1);
        Check("visible",r.Query<Label>().Visible().ToList().Count,3);
        var on=new Toggle(){value=true};r.Add(on);
        Check("toggled",r.Query<Toggle>().Checked().ToList().Count,1);
        var values=s.ForEach(e=>e.text.Length);
        Check("return",values[0]+values[1]+values[2]+values[3],20);
        int total=0;
        s.ForEach(e=>{total+=e.text.Length;});
        Check("action",total,20);
        s.ForEach(values,item=>item.text.Length);
        Check("append",values.Count,8);
        var labels=new List<Label>{x};s.ToList(labels);
        Check("list",labels.Count,5);
        total=0;foreach(var label in s)total+=label.text.Length;
        Check("foreach",total,20);
        Check("last",s.Last()==z?1:0,1);
        x.RemoveFromHierarchy();Check("remove",s.First()==y?1:0,1);
        Check("unique",r.Query().Name("tray").Children<Label>(new UniqueStyleString("row")).First()==next?1:0,1);
        Check("build",r.Query().OfType<Label>().Where(item=>item.name!="D").ToList().Count,2);
    }
    void Columns(){
        var root=document.rootVisualElement;
        results=root.Q<MultiColumnListView>("Ratings");
        crews=root.Q<MultiColumnTreeView>("Roster");
        result=root.Q<Label>("Result");
        Check("rankColumns",results.columns.Count,2);
        Check("crewColumns",crews.columns.Count,2);
        Check("defaultSort",(int)results.sortingMode,(int)ColumnSortingMode.Default);
        var time=results.columns["duration"];
        Check("title",time.title=="Time (s)"?1:0,1);
        Check("size",Mathf.RoundToInt(time.width.value),112);
        Check("maximum",Mathf.RoundToInt(time.maxWidth.value),170);
        Check("minimum",Mathf.RoundToInt(time.minWidth.value),80);
        Check("move",results.columns.reorderable?1:0,1);
        Check("first",results.columns.IsPrimary(results.columns[0])?1:0,1);
        var labels=new List<string>();
        foreach(var item in crews.columns)labels.Add(item.title);
        Check("labels",string.Join(",",labels)=="Race crews,Role"?1:0,1);
        names=new List<string>{"Cove","Sky","Oak","Fog","Mint","Cloud","Bluff","Rose","Blue","Moss","Moon","Plum"};
        times=new int[]{38,52,45,22,28,29,35,51,46,39,53,42};
        time.makeCell=()=>new Label(){name="stamp"};
        time.bindCell=(ve,i)=>{((Label)ve).text=times[i].ToString();binds++;};
        time.unbindCell=(ve,i)=>{((Label)ve).text="";unbound++;};
        time.comparison=(i,j)=>times[i].CompareTo(times[j]);
        results.itemsSource=names;
        results.Rebuild();
        var role=crews.columns["classification"];
        role.makeCell=()=>new Label(){name="role"};
        role.bindCell=(ve,i)=>((Label)ve).text=crews.GetParentIdForIndex(i)==-1?"Team":"Crew";
        crews.SetRootItems(new List<Member>{
            new Member(11,"Cove",new List<Member>{new Member(71,"Kai"),new Member(81,"Eden")}),
            new Member(24,"Sky",new List<Member>{new Member(18,"Ash"),new Member(62,"Skyler")}),
            new Member(35,"Oak")
        });
        crews.Rebuild();
        result.text="Round complete";
    }

    void ReadTable(int first,int fourth,int last){
        var controller=results.viewController;
        Check("size",controller.GetItemsCount(),12);
        Check("firstItem",controller.GetItemForIndex(0) as string==names[first]?1:0,1);
        Check("fourthItem",controller.GetItemForIndex(3) as string==names[fourth]?1:0,1);
        Check("lastItem",controller.GetItemForIndex(11) as string==names[last]?1:0,1);
        Save(controller.GetIdForIndex(0));Save(controller.GetIdForIndex(3));
        for(int i=0;i<results.itemsSource.Count;i++)
            Save(names.IndexOf((string)controller.GetItemForIndex(i)));
    }

    void ReadCrew(int count,int child,int id){
        Check("members",crews.GetTreeCount(),count);
        Check("childId",crews.GetIdForIndex(child),id);
        Check("parent",crews.GetParentIdForIndex(child),24);
        Check("child",crews.GetItemDataForIndex<string>(child)=="Ash"?1:0,1);
        Check("expanded",crews.IsExpanded(24)?1:0,1);
    }
    public void Update(){
        if(complete)return;
        if((step++%5)!=0)return;
        switch(stage){
            case 0:Queries();break;
            case 1:Columns();break;
            case 2:
                Check("cells",binds>0?1:0,1);
                Check("stamp",results.GetRootElementForIndex(0).Q<Label>("stamp").text=="38"?1:0,1);
                Check("role",crews.GetRootElementForIndex(0).Q<Label>("role").text=="Team"?1:0,1);
                Check("rows",crews.GetTreeCount(),7);
                Check("roots",new List<int>(crews.GetRootIds()).Count,3);
                ReadTable(0,3,11);
                crews.SetSelectionById(18);
                results.sortColumnDescriptions.Add(new SortColumnDescription("duration",SortDirection.Ascending));
                results.RefreshItems();
                break;
            case 3:
                ReadCrew(7,2,18);
                Check("crewIndex",crews.selectedIndex,2);
                Check("selected",crews.selectedItem as string=="Ash"?1:0,1);
                ReadTable(3,6,10);
                Check("fastest",results.GetRootElementForIndex(0).Q<Label>("stamp").text=="22"?1:0,1);
                Check("descriptions",results.sortColumnDescriptions.Count,1);
                results.ScrollToItem(11);
                crews.ExpandItem(11);
                break;
            case 4:
                ReadCrew(7,4,18);
                Check("selection",crews.selectedIndex,4);
                Check("unbind",unbound>0?1:0,1);
                Check("lastVisible",results.GetRootElementForIndex(11)!=null?1:0,1);
                crews.AddItem(new Member(15,"Finch"),24,0);
                results.sortColumnDescriptions[0].direction=SortDirection.Descending;
                results.RefreshItems();
                results.ScrollToItem(0);
                break;
            case 5:
                ReadCrew(8,5,18);
                Check("newChild",crews.GetItemDataForId<string>(15)=="Finch"?1:0,1);
                ReadTable(10,8,3);
                Check("reverse",results.GetRootElementForIndex(0).Q<Label>("stamp").text=="53"?1:0,1);
                Check("removed",crews.TryRemoveItem(15)?1:0,1);
                crews.CollapseItem(11);
                results.columns.ReorderDisplay(1,0);
                break;
            case 6:
                ReadCrew(7,2,18);
                Check("fixedIndex",results.columns[0].name=="name"?1:0,1);
                Check("sortCount",new List<SortColumnDescription>(results.sortedColumns).Count,1);
                results.sortColumnDescriptions.Clear();results.RefreshItems();
                crews.ExpandAll();
                break;
            case 7:
                ReadTable(0,3,11);
                ReadCrew(7,4,18);
                Check("captain",crews.GetItemDataForId<string>(71)=="Kai"?1:0,1);
                Check("role",crews.GetRootElementForIndex(4).Q<Label>("role").text=="Crew"?1:0,1);
                crews.CollapseAll();
                results.columns.ReorderDisplay(0,1);
                results.sortColumnDescriptions.Add(new SortColumnDescription(1,SortDirection.Ascending));
                results.RefreshItems();
                break;
            case 8:
                Check("closed",crews.IsExpanded(24)?1:0,0);
                Check("winner",results.viewController.GetItemForIndex(0) as string=="Fog"?1:0,1);
                Check("column",results.sortColumnDescriptions[0].column==results.columns[1]?1:0,1);
                result.text=(string)results.viewController.GetItemForIndex(0)+" wins in 22 s";
                Check("banner",result.text=="Fog wins in 22 s"?1:0,1);
                complete=true;
                break;
        }
        Mark();
    }
}
