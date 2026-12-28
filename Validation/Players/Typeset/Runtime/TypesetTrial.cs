using System;
using UnityEngine;
using TextEditor=UnityEngine.TextEditor;

// Drive the same editor directly in an IMGUI repaint in the macOS player
// and the signed Lens. Text and selections come from TextEditor itself.
public sealed class TypesetTrial : MonoBehaviour
{
    public int count, checks, stage;
    public int[] sections=new int[16];
    public float[] samples=new float[1200];
    public bool complete;
    public string failure;
    bool entered;
    void Check(bool ok,string reason){
        checks++;
        if(!ok&&string.IsNullOrEmpty(failure))failure=reason;
    }
    void Note(int v)=>samples[count++]=v;
    void End()=>sections[stage++]=count;
    void Record(string text)
    {
        int hash=0;
        if(text!=null)for(int i=0;i<text.Length;i++)hash=(hash*31+text[i])%65521;
        Note(text==null?-1:text.Length);Note(hash);
    }
    void Take(TextEditor e)
    {
        Check(e.cursorIndex>=0&&e.cursorIndex<=e.text.Length&&
            e.selectIndex>=0&&e.selectIndex<=e.text.Length,"cursor range");
        Note(e.cursorIndex);Note(e.selectIndex);Note(e.hasSelection?1:0);
        Record(e.text);Record(e.SelectedText);
    }
    void Set(TextEditor e,string text)
    {
        e.text=text;
        e.isMultiline=true;e.altCursorPosition=-1;
        e.cursorIndex=e.selectIndex=0;
    }
    static void Key(TextEditor e,KeyCode key,EventModifiers modifiers)
    {
        var input=new Event{type=EventType.KeyDown,keyCode=key,modifiers=modifiers};
        e.HandleKeyEvent(input);
    }
    void TextElements()
    {
        var info=new System.Globalization.StringInfo();
        foreach(var source in new[]{"f\u0301j","A🧡B","漢字かな","سَلام","\u0301\u0302a","e\u0301\u0327!"})
        {
            info.String=source;
            var starts=System.Globalization.StringInfo.ParseCombiningCharacters(source);
            Check(starts.Length==info.LengthInTextElements,"text elements");
            Record(info.String);
            Note(starts.Length);
            var iterator=System.Globalization.StringInfo.GetTextElementEnumerator(source);
            int hash=0, n=0;
            while(iterator.MoveNext())
            {
                string text=iterator.GetTextElement();
                bool same=iterator.ElementIndex==starts[n]&&text==info.SubstringByTextElements(n,1)&&
                    text==System.Globalization.StringInfo.GetNextTextElement(source,starts[n]);
                hash=hash*31+(same?starts[n]+1:-1000);
                n++;
            }
            Check(n==starts.Length,"enumeration");
            Note(hash);
            iterator.Reset();
            Check(iterator.MoveNext()&&iterator.ElementIndex==0,"reset");
            Record(info.SubstringByTextElements(1));
        }
        End();
    }
    void FontSelections(TextEditor e)
    {
        foreach(var value in new[]{"F","é","Ω","Я","∙","□","漢","ع","ก","😊","𐐷","𝄞","🧡","🕊","❤","न","한","Ա","\ue000","\u0378","\uf8ff","\u26f5","✓","🚀"})
        {
            Set(e,"."+value+"!");
            e.MoveTextStart();
            e.MoveRight();
            e.SelectRight();
            Take(e);
            e.DeleteSelection();
            Check(e.text==".!","remove whole source character");
        }
        End();
    }
    void Drive(TextEditor e)
    {
        // Edit and undo
        Set(e,"lantern trail");
        e.MoveTextStart();Take(e);
        e.MoveRight();Take(e);
        e.SelectRight();Take(e);
        e.ReplaceSelection("i");Take(e);
        e.Insert('t');Take(e);
        e.SaveBackup();Take(e);
        e.SelectAll();Take(e);
        e.DeleteSelection();Take(e);
        e.Undo();Take(e);
        e.OnFocus();Take(e);
        e.OnLostFocus();Take(e);
        End();
        // Word selection
        Set(e,"reef 12, blue moon");
        e.MoveTextStart();Take(e);
        e.MoveWordRight();Take(e);
        e.SelectWordRight();Take(e);
        e.SelectWordLeft();Take(e);
        e.SelectNone();Take(e);
        e.cursorIndex=e.selectIndex=10;Take(e);
        e.SelectCurrentWord();Take(e);
        e.SelectNone();Take(e);
        e.MoveWordLeft();Take(e);
        e.MoveToStartOfNextWord();Take(e);
        e.MoveToEndOfPreviousWord();Take(e);
        e.SelectToStartOfNextWord();Take(e);
        e.SelectToEndOfPreviousWord();Take(e);
        e.SelectNone();Take(e);
        e.MoveTextEnd();Take(e);
        e.DeleteWordBack();Take(e);
        e.MoveTextStart();Take(e);
        e.DeleteWordForward();Take(e);
        End();
        // Paragraphs
        Set(e,"dawn\nstone\nmidnight");
        e.MoveTextStart();Take(e);
        e.MoveParagraphForward();Take(e);
        e.MoveLineEnd();Take(e);
        e.MoveParagraphBackward();Take(e);
        e.MoveTextEnd();Take(e);
        e.MoveLineStart();Take(e);
        e.SelectParagraphBackward();Take(e);
        e.SelectNone();Take(e);
        e.MoveTextStart();Take(e);
        e.SelectParagraphForward();Take(e);
        e.cursorIndex=e.selectIndex=7;Take(e);
        e.SelectCurrentParagraph();Take(e);
        e.SelectNone();Take(e);
        e.MoveTextEnd();Take(e);
        e.DeleteLineBack();Take(e);
        End();
        // Supplementary characters
        Set(e,"a🌿b 🌕");
        e.MoveTextStart();Take(e);
        e.MoveRight();Take(e);
        e.MoveRight();Take(e);
        e.Backspace();Take(e);
        e.MoveTextEnd();Take(e);
        e.MoveLeft();Take(e);
        e.Delete();Take(e);
        e.ReplaceSelection("🧡");Take(e);
        e.MoveLeft();Take(e);
        e.MoveRight();Take(e);
        e.SelectLeft();Take(e);
        e.DeleteSelection();Take(e);
        End();
        // Line geometry
        Set(e,"aaa\naaa\naaa");
        e.cursorIndex=e.selectIndex=1;Take(e);
        e.MoveDown();Take(e);
        e.MoveUp();Take(e);
        e.SelectDown();Take(e);
        e.SelectUp();Take(e);
        e.SelectNone();Take(e);
        e.MoveGraphicalLineEnd();Take(e);
        e.MoveGraphicalLineStart();Take(e);
        e.SelectGraphicalLineEnd();Take(e);
        e.SelectGraphicalLineStart();Take(e);
        e.ExpandSelectGraphicalLineStart();Take(e);
        e.ExpandSelectGraphicalLineEnd();Take(e);
        End();
        // Key events
        Set(e,"abcde");
        e.MoveTextEnd();Take(e);
        Key(e,KeyCode.LeftArrow,EventModifiers.None);Take(e);
        Key(e,KeyCode.LeftArrow,EventModifiers.Shift);Take(e);
        Key(e,KeyCode.Backspace,EventModifiers.None);Take(e);
        Key(e,KeyCode.RightArrow,EventModifiers.None);Take(e);
        Key(e,KeyCode.LeftArrow,EventModifiers.None);Take(e);
        Key(e,KeyCode.Delete,EventModifiers.None);Take(e);
        End();
        // Pointer selection
        Set(e,"beacon");
        e.MoveTextEnd();Take(e);
        e.MoveCursorToPosition(new Vector2(-120,10));Take(e);
        e.MouseDragSelectsWholeWords(false);Take(e);
        e.SelectToPosition(new Vector2(900,10));Take(e);
        e.SelectNone();Take(e);
        e.cursorIndex=1;Take(e);
        e.selectIndex=3;Take(e);
        e.MoveAltCursorToPosition(new Vector2(900,10));Take(e);
        e.MoveSelectionToAltCursor();Take(e);
        e.DblClickSnap(TextEditor.DblClickSnapping.WORDS);Take(e);
        e.MouseDragSelectsWholeWords(true);Take(e);
        e.SelectToPosition(new Vector2(-120,10));Take(e);
        e.MouseDragSelectsWholeWords(false);Take(e);
        End();
    }
    void OnGUI()
    {
        if(entered||Time.frameCount<2||Event.current.type!=EventType.Repaint)return;
        entered=true;
        int old=GUIUtility.keyboardControl;
        try{
            var id=GUIUtility.GetControlID(FocusType.Keyboard);
            var e=(TextEditor)GUIUtility.GetStateObject(typeof(TextEditor),id);
            Check(ReferenceEquals(e,GUIUtility.GetStateObject(typeof(TextEditor),id)),"state");
            e.controlID=id;
            e.style=new GUIStyle(GUI.skin.textArea){alignment=TextAnchor.UpperLeft,
                fontSize=16,wordWrap=false,richText=false};
            e.position=new Rect(12,12,500,180);
            GUIUtility.keyboardControl=id;e.DetectFocusChange();
            Drive(e);
            TextElements();
            FontSelections(e);
            Set(e,"Light the lanterns");
            e.MoveTextEnd();e.SelectWordLeft();
            Check(e.hasSelection,"final word");
            e.UpdateScrollOffsetIfNeeded(Event.current);
            e.DrawCursor(e.text);
        }catch(Exception error){failure=error.GetType().Name+" "+error.Message;}
        finally{GUIUtility.keyboardControl=old;}
        complete=string.IsNullOrEmpty(failure);
    }
}
