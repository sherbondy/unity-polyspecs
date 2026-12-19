using System;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PolySpecs.Editor
{
    // Only a currently focused field on the Unity main thread
    // can receive edits. Clients cannot specify a Unity object or event.
    internal sealed class LiveKeyboard
    {
        const int MaxLength=1024;
        // An adapter for XRI can bind to the actual UI press. A client
        // moving a hand near a selected field never owns its keyboard.
        internal static Action<EventSystem,Action<GameObject,SpatialSource>> Bind;
        readonly int[] peers=new int[3];
        readonly double[] observed=new double[3];
        int lastPeer,peer,epoch,revision,request,sentAnchor,sentFocus;
        double at;
        Selectable pressed;
        Action<GameObject,SpatialSource> onPress;
        Selectable field,previous;
        string sent="";
        // Keep the player and the Editor on the installed validation rules.
        static Func<T,string,int,char,char> Filter<T>() where T:Selectable
        {
            var method=typeof(T).GetMethod("Validate",
                System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Instance,null,
                new[]{typeof(string),typeof(int),typeof(char)},null);
            return (Func<T,string,int,char,char>)method?.CreateDelegate(typeof(Func<T,string,int,char,char>));
        }
#if !UNITY_6000_7_OR_NEWER
        static readonly Func<InputField,string,int,char,char> BasicValidate=Filter<InputField>();
#endif
        static readonly Func<TMP_InputField,string,int,char,char> TmpValidate=Filter<TMP_InputField>();
        static bool Active=>Application.isPlaying&&!EditorApplication.isPaused&&PlayToLens.TextInput;
        internal void Observe(JObject m,int current)
        {
            if(!Active)return;
            Bind?.Invoke(EventSystem.current,onPress??=Press);
            int slot=(int)m["slot"];
            if((uint)slot>=peers.Length)return;
            peers[slot]=(int?)m["e"]==current&&(bool?)m["cancel"]!=true?(int?)m["peer"]??0:0;
            observed[slot]=EditorApplication.timeSinceStartup;
        }
        void Press(GameObject target,SpatialSource source)
        {
            int slot=(int)source;
            if(!Active||!target||(uint)slot>=peers.Length||peers[slot]==0||
                EditorApplication.timeSinceStartup-observed[slot]>.75)return;
            var control=target.GetComponentInParent<Selectable>();
            if(!(control is InputField||control is TMP_InputField))return;
            pressed=control;lastPeer=peers[slot];at=EditorApplication.timeSinceStartup;
            previous=null;
        }
        internal void Reset(LiveTransport connection)
        {
            if(onPress==null&&peer==0)return;
            Close(connection);previous=pressed=null;lastPeer=0;at=0;
            Array.Clear(peers,0,peers.Length);
            Bind?.Invoke(null,null);onPress=null;
        }
        void Close(LiveTransport connection)
        {
            if(peer!=0)connection?.Send(JsonConvert.SerializeObject(new{v=1,t="text",op="close",e=epoch,peer,request}));
            field=null;peer=0;revision=0;sent="";
        }
        static bool Allowed(Selectable c)
        {
            if(!c||!c.isActiveAndEnabled||!c.IsInteractable()||!EventSystem.current||
                EventSystem.current.currentSelectedGameObject!=c.gameObject)return false;
            if(c is InputField u)
                return u.isFocused&&!u.readOnly&&u.inputType!=InputField.InputType.Password&&
                    u.text.Length<=MaxLength;
            if(c is TMP_InputField tmp)
                return tmp.isFocused&&!tmp.readOnly&&tmp.inputType!=TMP_InputField.InputType.Password&&
                    tmp.text.Length<=MaxLength;
            return false;
        }
        string Text=>field is InputField basic?basic.text:((TMP_InputField)field).text;
        internal static int Boundary(string value,int offset)
        {
            offset=Math.Max(0,Math.Min(value.Length,offset));
            if(offset>0&&offset<value.Length&&char.IsSurrogatePair(value,offset-1))offset--;
            return offset;
        }
        static string Line(Selectable c)=>c is InputField basic?basic.lineType.ToString():((TMP_InputField)c).lineType.ToString();
        static (int anchor,int focus) Range(Selectable c,string value)
        {
            if(c is InputField u)
                return (Boundary(value,u.selectionAnchorPosition),Boundary(value,u.selectionFocusPosition));
            var tmp=(TMP_InputField)c;
            return (Boundary(value,tmp.selectionStringAnchorPosition),Boundary(value,tmp.selectionStringFocusPosition));
        }
        internal static void Select(Selectable c,string value,int anchor,int focus)
        {
            anchor=Boundary(value,anchor);
            focus=Boundary(value,focus);
            if(c is InputField u){
                u.selectionAnchorPosition=anchor;
                u.selectionFocusPosition=focus;
            }else{
                var tmp=(TMP_InputField)c;
                tmp.selectionStringAnchorPosition=anchor;
                tmp.selectionStringFocusPosition=focus;
            }
        }
        static string Clean(string text,bool multi)
        {
            text=text.Replace("\0","");
            return multi?text.Replace("\r\n","\n").Replace("\r","\n"):
                text.Replace("\n","").Replace("\r","").Replace("\t","");
        }
        void Sync(LiveTransport connection)
        {
            if(!Allowed(field)){Close(connection);return;}
            var value=Text;
            var (anchor,focus)=Range(field,value);
            if(value==sent&&anchor==sentAnchor&&focus==sentFocus)return;
            sent=value;sentAnchor=anchor;sentFocus=focus;
            connection.Send(JsonConvert.SerializeObject(new{v=1,t="text",op="sync",e=epoch,peer,request,revision,value,anchor,focus}));
        }
        internal void Tick(LiveTransport connection,int current,System.Collections.Generic.HashSet<int> members)
        {
            if(!Active||!connection.Paired||!EventSystem.current){Reset(connection);return;}
            var go=EventSystem.current.currentSelectedGameObject;
            Selectable c=go&&members.Contains(LiveObjectIds.Get(go))?go.GetComponent<Selectable>():null;
            if(!Allowed(c))c=null;
            if(peer!=0&&(field!=c||epoch!=current||!field))Close(connection);
            if(peer!=0){Sync(connection);return;}
            if(!c){previous=null;return;}
            if(c==previous)return;
            previous=c;
            if(c!=pressed||lastPeer==0||EditorApplication.timeSinceStartup-at>1.25)return;
            pressed=null;
            field=c;epoch=current;peer=lastPeer;revision=0;
            request=request>=int.MaxValue?1:request+1;
            string layout;
            bool selectAll=true;
            if(field is InputField u)layout=SceneCompiler.KeyboardLayout(false,u.characterValidation.ToString(),u.keyboardType);
            else{
                var tmp=(TMP_InputField)field;
                layout=SceneCompiler.KeyboardLayout(false,tmp.characterValidation.ToString(),tmp.keyboardType);
                selectAll=tmp.onFocusSelectAll;
            }
            sent=Text;
            (sentAnchor,sentFocus)=Range(field,sent);
            string line=Line(field);
            int anchor=selectAll?0:sentAnchor,focus=selectAll?sent.Length:sentFocus;
            connection.Send(JsonConvert.SerializeObject(new{v=1,t="text",op="open",e=epoch,peer,request,layout,selectAll,value=sent,line,anchor,focus}));
        }
        static string Limit(string text,int limit)
        {
            limit=limit>0?Math.Min(limit,MaxLength):MaxLength;
            int n=Math.Min(text.Length,limit);
            if(n>0&&char.IsHighSurrogate(text[n-1]))n--;
            return n==text.Length?text:text.Substring(0,n);
        }
        internal static string Validate(Selectable field,string text)
        {
            var u=field as InputField;
            var tmp=field as TMP_InputField;
            int limit=u?u.characterLimit:tmp.characterLimit;
            if(u){
                // uGUI owns its custom delegate. Calling it here would
                // validate each key twice when Receive assigns u.text.
#if UNITY_6000_7_OR_NEWER
                if(u.onValidateInput!=null||u.characterValidation!=InputField.CharacterValidation.None)
                    return text;
#else
                if(u.onValidateInput==null&&u.characterValidation!=InputField.CharacterValidation.None&&
                    limit>0&&text.Length>limit&&BasicValidate!=null){
                    string basic="";
                    foreach(var code in text){
                        char next=BasicValidate(u,basic,basic.Length,code);
                        if(next!='\0')basic+=next;
                        if(basic.Length>=limit)break;
                    }
                    return Limit(basic,limit);
                }
#endif
                return Limit(text,limit);
            }
            if(tmp.onValidateInput==null&&tmp.characterValidation==TMP_InputField.CharacterValidation.None)
                return Limit(text,limit);
            string output="";
            foreach(var code in text){
                if(!tmp)throw new InvalidOperationException("The text field no longer exists.");
                char next;
                if(tmp.onValidateInput!=null)next=tmp.onValidateInput(output,output.Length,code);
                else if(tmp.characterValidation==TMP_InputField.CharacterValidation.CustomValidator){
                    // Match the TMP mobile loop. A validator can mutate the
                    // full string via ref, return a character or do both.
                    // Calling TMP's private Validate here would also update
                    // the field before its setter could fire onValueChanged.
                    if(!tmp.inputValidator)continue;
                    var before=output;
                    int pos=output.Length;
                    next=tmp.inputValidator.Validate(ref output,ref pos,code);
                    if(output==null||output.Length>MaxLength)throw new InvalidOperationException("Invalid validator output.");
                    if(before!=output)continue;
                }else{
                    if(TmpValidate==null)throw new MissingMethodException("TMP_InputField.Validate");
                    next=TmpValidate(tmp,output,output.Length,code);
                }
                if(next!='\0')output+=next;
            }
            return Limit(output,limit);
        }
        internal static string Prepare(Selectable c,string value)=>Clean(value,Line(c)!="SingleLine");
        static bool ReadRange(JObject m,string input,out int anchor,out int focus)
        {
            anchor=focus=input.Length;
            if(m["anchor"]==null&&m["focus"]==null)return false;
            if(m["anchor"]?.Type!=JTokenType.Integer||m["focus"]?.Type!=JTokenType.Integer)return false;
            if(!int.TryParse(m["anchor"].ToString(),out var a)||!int.TryParse(m["focus"].ToString(),out var b))return false;
            if(a<0||a>input.Length||b<0||b>input.Length)return false;
            anchor=a;focus=b;
            return true;
        }
        internal bool Receive(JObject m,LiveTransport connection)
        {
            if(peer==0||(int?)m["peer"]!=peer||(int?)m["request"]!=request||(int?)m["e"]!=epoch)return false;
            string op=(string)m["op"];
            if(!Active||!Allowed(field)){Close(connection);return false;}
            if(op!="lost"){
                if((int?)m["revision"]!=revision+1||m["value"]?.Type!=JTokenType.String||
                    ! (op=="change"||op=="submit"||op=="dismiss"))return false;
                string input=(string)m["value"];
                if(input.Length>MaxLength)return false;
                bool selected=ReadRange(m,input,out var anchor,out var focus);
                if(!selected&&(m["anchor"]!=null||m["focus"]!=null))return false;
                revision++;sent=input;sentAnchor=anchor;sentFocus=focus;
                string value=Prepare(field,input);
                try{
                    if(Text!=value){
                        value=Validate(field,value);
                        if(!Allowed(field)){Close(connection);return false;}
                        if(field is InputField u)u.text=value;
                        else if(field is TMP_InputField tmp)tmp.text=value;
                    }
                    if(!Allowed(field)){Close(connection);return true;}
                    if(selected){
                        var accepted=Text;
                        int Map(int index){
                            index=Boundary(input,index);
                            if(input==accepted)return index;
                            // Preserve an unchanged prefix or suffix even if
                            // the keyboard edited the middle of a selection.
                            if(index==input.Length)return accepted.Length;
                            int remaining=input.Length-index;
                            if(remaining<=accepted.Length&&string.CompareOrdinal(input,index,accepted,accepted.Length-remaining,remaining)==0)
                                return accepted.Length-remaining;
                            return Math.Min(index,accepted.Length);
                        }
                        Select(field,accepted,Map(anchor),Map(focus));
                    }
                }catch(Exception error){
                    // A game callback can destroy the field, throw or return
                    // an invalid value. Do not log a player's typed text.
                    Close(connection);
                    Debug.LogWarning("Play to Lens closed the input session after "+error.GetType().Name+". Check the field's validator and callbacks.");
                    return false;
                }
                if(op=="change"){Sync(connection);return true;}
            }
            var target=field;
            field=null;peer=0;revision=0;sent="";
            if(target is InputField basic){
                if(op=="submit")basic.onSubmit.Invoke(basic.text);
                if(basic&&basic.isFocused)basic.DeactivateInputField();
            }else if(target is TMP_InputField advanced){
                if(op=="submit")advanced.onSubmit.Invoke(advanced.text);
                if(advanced&&advanced.isFocused)advanced.DeactivateInputField();
            }
            return true;
        }
    }
}
