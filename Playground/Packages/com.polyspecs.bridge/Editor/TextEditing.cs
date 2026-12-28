using System;
using System.Reflection;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesTextLayout {get;private set;}

        // Use the installed IMGUI editor, including subclass callbacks, and
        // TextCore's managed editing and selection algorithms. Only layout,
        // clipboard access, input and drawing are owned by the Lens host.
        static bool TextEditingRecord(Type type)
        {
            if(type==typeof(TextEditor))return true;
            if(type.IsArray||type.IsEnum||type.IsPointer||type.IsByRef||
                ModuleName(type.Assembly)!="UnityEngine.TextCoreTextEngineModule")return false;
            var root=type;
            while(root.IsNested)root=root.DeclaringType;
            return root.FullName is "UnityEngine.TextEditingUtilities" or "UnityEngine.TextSelectingUtilities";
        }

        static bool LayoutAccessor(MethodBase m)
        {
            var t=m.DeclaringType;
            if(t.Namespace!="UnityEngine.TextCore.Text"||
                ModuleName(t.Assembly)!="UnityEngine.TextCoreTextEngineModule")return false;
            if(t.Name is not ("TextHandle" or "TextInfo"))return false;
            return m.Name is "GetCorrespondingStringIndex" or "GetCorrespondingCodePointIndex" or
                "GetFirstCharacterIndexOnLine" or "GetLastCharacterIndexOnLine" or
                "GetLineInfoFromCharacterIndex" or "GetLineNumber" or "LineDownCharacterPosition" or
                "LineUpCharacterPosition" or "IndexOf" or "LastIndexOf" or "Substring";
        }

        // TextCore also contains a native advanced-layout backend. The
        // immediate-mode surface supplies the managed TextInfo layout.
        // Only calls on this inside that implementation have a fixed value.
        static bool ManagedLayoutProbe(MethodBase m)=>!m.IsStatic&&m.Name=="get_useAdvancedText"&&
            (TextEditingRecord(m.DeclaringType)||m.DeclaringType.FullName=="UnityEngine.TextCore.Text.TextHandle"&&
            ModuleName(m.DeclaringType.Assembly)=="UnityEngine.TextCoreTextEngineModule");

        string TextLayoutCall(MethodBase method,string self,string arguments)
        {
            var t=method.DeclaringType;
            string name=method.Name;
            if(t==typeof(TextEditor))UsesIMGUI=UsesTextLayout=true;
            if(t.Namespace!="UnityEngine"&&t.Namespace!="UnityEngine.TextCore.Text")return null;
            bool bridge=t.FullName switch{
                "UnityEngine.ITextSelectionSource"=>name=="get_text",
                "UnityEngine.IMGUITextHandle"=>name is "IsAdvancedTextEnabled" or "GetTextHandle" or
                    "HasClickedOnLink" or "HasClickedOnHREF",
                "UnityEngine.TextCore.Text.TextHandle"=>name is "get_useAdvancedText" or
                    "get_TextInfoNode" or "get_IsPlaceholder" or "get_characterCount" or "get_preferredSize" or "get_textInfo" or
                    "GetCursorIndexFromPosition" or "AddToPermanentCache" or "AddToPermanentCacheAndGenerateMesh" or
                    "PointsToPixels",
                "UnityEngine.GUIStyle"=>name is "GetPreferredSize" or "GetHyperlinkRects" or
                    "Internal_GetTextRectOffset" or "set_Internal_clipOffset",
                "UnityEngine.GUIContent"=>name is "SetTextWithoutNotify" or "get_textWithWhitespace" or
                    "add_OnTextChanged" or "remove_OnTextChanged",
                "UnityEngine.StytemCopyBuffer"=>name is "get_systemCopyBuffer" or "set_systemCopyBuffer",
                "UnityEngine.GUIUtility"=>name is "get_compositionString" or "set_compositionCursorPos",
                "UnityEngine.GUIClip"=>name=="UnclipToWindow",
                _=>false
            };
            if(!bridge)return null;
            if(ModuleName(t.Assembly) is not ("UnityEngine.IMGUIModule" or "UnityEngine.TextCoreTextEngineModule" or
                "UnityEngine.CoreModule"))
                return null;
            UsesIMGUI=UsesTextLayout=UsesValues=true;
            if(t.Name=="ITextSelectionSource")UsesSpans=true;
            if(t.Name=="StytemCopyBuffer")UsesCopyBuffer=true;
            if(t==typeof(GUIUtility))UsesSoftInput=true;
            return "R.imgui.edit("+Quote(t.Name)+","+Quote(name)+","+(method.IsStatic?"null":self)+","+arguments+")";
        }
    }
}
