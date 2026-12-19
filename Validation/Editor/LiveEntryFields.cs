using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using PolySpecs.Arcade;
using System;

// Run through the CLI in a disposable copy of Beacon Atlas in Play Mode.
// The original scene and game assets stay unchanged. Use synthetic data only.
if(!Application.isBatchMode||!Application.isPlaying||!PlayToLens.Enabled||PlayToLens.WiFi||
   !PlayToLens.TextInput||PlayToLens.Paired||SceneManager.GetActiveScene().name!="Beacon Atlas")
    throw new InvalidOperationException("Start the loopback test host and enter Beacon Atlas first");
Application.targetFrameRate=60;
var game=UnityEngine.Object.FindAnyObjectByType<BeaconAtlas>();
var field=game.entry;
if(!game.enabled||game.linked!=0)throw new InvalidOperationException("Open a fresh round");
field.onValueChanged.RemoveAllListeners();
field.onSubmit.RemoveAllListeners();
EventSystem.current.SetSelectedGameObject(null);
field.contentType=InputField.ContentType.Custom;
field.characterLimit=32;
// Fit both lines inside the sample's original one-line viewport.
field.textComponent.resizeTextForBestFit=false;
field.textComponent.fontSize=30;
field.characterValidation=InputField.CharacterValidation.None;
field.lineType=InputField.LineType.MultiLineNewline;
field.SetTextWithoutNotify("ABCD");
field.onValidateInput=(s,i,ch)=>ch=='#'?'\0':ch;
int edits=0,submits=0,ends=0;
Action refresh=()=>game.step.text=edits+" / "+submits+" / "+ends;
field.onValueChanged.AddListener(_=>{edits++;refresh();});
field.onSubmit.AddListener(_=>{submits++;refresh();});
field.onEndEdit.AddListener(_=>{ends++;refresh();});
refresh();
PlayToLens.Resync();
return new{prepared=field.text=="ABCD",line=field.lineType.ToString()};
