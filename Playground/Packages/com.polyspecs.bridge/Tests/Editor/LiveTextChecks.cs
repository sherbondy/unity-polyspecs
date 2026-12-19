using System;
using NUnit.Framework;
using PolySpecs.Editor;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks.Editor
{
    public sealed class LiveTextChecks
    {
        public sealed class CodeValidator : TMP_InputValidator
        {
            internal int visits;
            public override char Validate(ref string text,ref int pos,char ch)
            {
                visits++;
                if(ch=='!'){text=text.Insert(pos++,"Z");return '\0';}
                if(ch=='?')return 'Q';
                if(ch=='-'){text="";pos=0;return '\0';}
                if(ch<'a'||ch>'z')return '\0';
                ch=char.ToUpperInvariant(ch);
                text=text.Insert(pos++,ch.ToString());
                return ch;
            }
        }

        GameObject root;
        [SetUp]
        public void Create()
        {
            root=new GameObject("Text check",typeof(RectTransform));
            root.SetActive(false);
        }
        [TearDown]
        public void Cleanup()=>Object.DestroyImmediate(root);

        [Test]
        public void TmpCustomValidationPreservesRefEditsWithoutDoubleInsertion()
        {
            var field=root.AddComponent<TMP_InputField>();
            var rules=ScriptableObject.CreateInstance<CodeValidator>();
            try{
                field.inputValidator=rules;
                field.characterValidation=TMP_InputField.CharacterValidation.CustomValidator;
                int edits=0;
                field.onValueChanged.AddListener(_=>edits++);
                Assert.AreEqual("AZQB",LiveKeyboard.Validate(field,"a!3?b"));
                Assert.AreEqual(5,rules.visits);
                Assert.AreEqual(0,edits);
                Assert.AreEqual("",field.text);
                field.characterLimit=2;
                // TMP applies the limit after processing the full replacement.
                Assert.AreEqual("CD",LiveKeyboard.Validate(field,"ab-cde"));
                Assert.AreEqual(11,rules.visits);
                field.onValidateInput=(s,i,c)=>c=='5'?'Y':'\0';
                Assert.AreEqual("Y",LiveKeyboard.Validate(field,"a5"));
                Assert.AreEqual(11,rules.visits,"The delegate takes precedence");
            }finally{Object.DestroyImmediate(rules);}
        }

        [Test]
        public void TmpRegexUsesTheInstalledFilterAndDoesNotEditTheCurrentValue()
        {
            var field=root.AddComponent<TMP_InputField>();
            field.characterValidation=TMP_InputField.CharacterValidation.Regex;
            var config=new SerializedObject(field);
            config.FindProperty("m_RegexValue").stringValue="^[2-7]$";
            config.ApplyModifiedPropertiesWithoutUndo();
            Assert.AreEqual("267",LiveKeyboard.Validate(field,"126780"));
            Assert.AreEqual("",field.text);
        }

        [Test]
        public void SingleLineAndMultilineUseDifferentLineBreakRules()
        {
            var field=root.AddComponent<InputField>();
            const string raw="a\0b\tc\r\nd\re\n";
            Assert.AreEqual("abcde",LiveKeyboard.Prepare(field,raw));
            field.lineType=InputField.LineType.MultiLineSubmit;
            Assert.AreEqual("ab\tc\nd\ne\n",LiveKeyboard.Prepare(field,raw));
            field.lineType=InputField.LineType.MultiLineNewline;
            Assert.AreEqual("ab\tc\nd\ne\n",LiveKeyboard.Prepare(field,raw));
        }

        [Test]
        public void UguiDelegateIsCalledOncePerCharacterByTheInstalledSetter()
        {
            var field=root.AddComponent<InputField>();
            int calls=0;
            field.onValidateInput=(s,i,c)=>{calls++;return char.IsDigit(c)?c:'\0';};
            field.characterLimit=2;
            field.text=LiveKeyboard.Validate(field,"a1b2");
#if UNITY_6000_7_OR_NEWER
            Assert.AreEqual("12",field.text);
            Assert.AreEqual(4,calls);
#else
            Assert.AreEqual("1",field.text);
            Assert.AreEqual(2,calls);
#endif
        }

        [Test]
        public void CursorAndCharacterLimitsPreserveSurrogatePairs()
        {
            const string text="A\ud83c\udfeeB";
            Assert.AreEqual(0,LiveKeyboard.Boundary(text,-1));
            Assert.AreEqual(1,LiveKeyboard.Boundary(text,2));
            Assert.AreEqual(3,LiveKeyboard.Boundary(text,3));
            Assert.AreEqual(4,LiveKeyboard.Boundary(text,15));
            var field=root.AddComponent<TMP_InputField>();
            field.characterLimit=2;
            Assert.AreEqual("A",LiveKeyboard.Validate(field,text));
            field.characterLimit=3;
            Assert.AreEqual(text.Substring(0,3),LiveKeyboard.Validate(field,text));
        }
    }
}
