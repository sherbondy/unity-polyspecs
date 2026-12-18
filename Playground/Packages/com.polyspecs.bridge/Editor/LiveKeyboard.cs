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
    // Only a currently focused single-line field on the Unity main thread
    // can receive edits. Clients cannot specify a Unity object or event.
    internal sealed class LiveKeyboard
    {
        const int MaxLength=1024;
        // An adapter for XRI can bind to the actual UI press. A client
        // moving a hand near a selected field never owns its keyboard.
        internal static Action<EventSystem,Action<GameObject,SpatialSource>> Bind;
        readonly int[] peers=new int[3];
        readonly double[] observed=new double[3];
        int lastPeer,peer,epoch,revision,request;
        double at;
        Selectable pressed;
        Action<GameObject,SpatialSource> onPress;
        Selectable field,previous;
        string sent="";
        // Unity's input modules validate typed characters in order, but the
        // public uGUI setter truncates *before* filtering a programmatic
        // assignment. Reuse the installed versions of the built-in filters.
        static Func<T,string,int,char,char> Filter<T>() where T:Selectable
        {
            var method=typeof(T).GetMethod("Validate",
                System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Instance,null,
                new[]{typeof(string),typeof(int),typeof(char)},null);
            return (Func<T,string,int,char,char>)method?.CreateDelegate(typeof(Func<T,string,int,char,char>));
        }
        static readonly Func<InputField,string,int,char,char> BasicValidate=Filter<InputField>();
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
                    u.lineType==InputField.LineType.SingleLine&&u.text.Length<=MaxLength;
            if(c is TMP_InputField tmp)
                return tmp.isFocused&&!tmp.readOnly&&tmp.inputType!=TMP_InputField.InputType.Password&&
                    tmp.lineType==TMP_InputField.LineType.SingleLine&&tmp.text.Length<=MaxLength&&
                    tmp.characterValidation!=TMP_InputField.CharacterValidation.CustomValidator&&
                    tmp.characterValidation!=TMP_InputField.CharacterValidation.Regex;
            return false;
        }
        string Text=>field is InputField basic?basic.text:((TMP_InputField)field).text;
        void Sync(LiveTransport connection)
        {
            if(!Allowed(field)){Close(connection);return;}
            if(Text==sent)return;
            sent=Text;
            connection.Send(JsonConvert.SerializeObject(new{v=1,t="text",op="sync",e=epoch,peer,request,revision,value=sent}));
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
            connection.Send(JsonConvert.SerializeObject(new{v=1,t="text",op="open",e=epoch,peer,request,layout,selectAll,value=sent}));
        }
        static string Limit(string text,int limit)
        {
            if(limit<=0||text.Length<=limit)return text;
            if(char.IsHighSurrogate(text[limit-1]))limit--;
            return text.Substring(0,limit);
        }
        internal static string Validate(Selectable field,string text)
        {
            var u=field as InputField;
            var tmp=field as TMP_InputField;
            int limit=u?u.characterLimit:tmp.characterLimit;
            // A uGUI custom delegate runs in u.text. Do not invoke it twice.
            if(u&&(u.onValidateInput!=null||u.characterValidation==InputField.CharacterValidation.None||
                limit<=0||text.Length<=limit||BasicValidate==null))return Limit(text,limit);
            if(tmp&&tmp.onValidateInput==null&&tmp.characterValidation==TMP_InputField.CharacterValidation.None)
                return Limit(text,limit);
            string output="";
            foreach(var code in text){
                if(limit>0&&output.Length>=limit)break;
                char next=u?BasicValidate(u,output,output.Length,code):
                    tmp.onValidateInput!=null?tmp.onValidateInput(output,output.Length,code):
                    TmpValidate!=null?TmpValidate(tmp,output,output.Length,code):'\0';
                if(next!='\0')output+=next;
            }
            if(output.Length>0&&char.IsHighSurrogate(output[output.Length-1]))output=output.Substring(0,output.Length-1);
            return output;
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
                revision++;sent=input;
                input=input.Replace("\0","").Replace("\n","").Replace("\r","").Replace("\t","");
                if(Text!=input){
                    input=Validate(field,input);
                    if(!Allowed(field)){Close(connection);return false;}
                    if(field is InputField u)u.text=input;
                    else if(field is TMP_InputField tmp)tmp.text=input;
                }
                if(!Allowed(field)){Close(connection);return true;}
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
