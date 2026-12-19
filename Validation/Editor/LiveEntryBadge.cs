using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using PolySpecs.Arcade;
using PolySpecs.Checks;
using TMPro;
using System;

// Run through the CLI in a disposable copy of Beacon Atlas in Play Mode.
// The original scene and game assets stay unchanged. Use synthetic data only.
if(!Application.isBatchMode||!Application.isPlaying||!PlayToLens.Enabled||PlayToLens.WiFi||
   !PlayToLens.TextInput||PlayToLens.Paired||SceneManager.GetActiveScene().name!="Beacon Atlas")
    throw new InvalidOperationException("Start the loopback test host and enter Beacon Atlas first");
Application.targetFrameRate=60;
var game=UnityEngine.Object.FindAnyObjectByType<BeaconAtlas>();
if(!game.enabled||game.linked!=0)throw new InvalidOperationException("Open a fresh round");
EventSystem.current.SetSelectedGameObject(null);
var rect=(RectTransform)game.entry.transform;
game.entry.gameObject.SetActive(false);
var row=new GameObject("Plate",typeof(RectTransform),typeof(Image));
row.SetActive(false);
var box=(RectTransform)row.transform;
box.SetParent(rect.parent,false);
box.anchorMin=rect.anchorMin;
box.anchorMax=rect.anchorMax;
box.pivot=rect.pivot;
box.sizeDelta=rect.sizeDelta;
box.anchoredPosition3D=rect.anchoredPosition3D;
box.localScale=rect.localScale;
var label=new GameObject("Badge",typeof(RectTransform),typeof(TextMeshProUGUI));
label.transform.SetParent(box,false);
var t=label.GetComponent<TextMeshProUGUI>();
t.rectTransform.sizeDelta=rect.rect.size-new Vector2(18,8);
t.alignment=TextAlignmentOptions.Center;
t.fontSize=30;
t.richText=false;
t.raycastTarget=false;
var field=row.AddComponent<TMP_InputField>();
field.targetGraphic=box.GetComponent<Image>();
field.textViewport=box;
field.textComponent=t;
field.onFocusSelectAll=false;
field.characterLimit=12;
field.lineType=TMP_InputField.LineType.MultiLineSubmit;
var rules=ScriptableObject.CreateInstance<BadgeValidator>();
field.inputValidator=rules;
field.characterValidation=TMP_InputField.CharacterValidation.CustomValidator;
int edits=0,submits=0,ends=0;
Action refresh=()=>game.step.text=edits+" / "+submits+" / "+ends+" / "+rules.visits;
field.onValueChanged.AddListener(value=>{
    edits++;
    if(value=="READ")field.readOnly=true;
    refresh();
});
field.onSubmit.AddListener(value=>{submits++;refresh();});
field.onEndEdit.AddListener(value=>{ends++;refresh();});
row.SetActive(true);
refresh();
PlayToLens.Resync();
return new{prepared=field.interactable,line=field.lineType.ToString(),filter=field.characterValidation.ToString()};
