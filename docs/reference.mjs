import { readdirSync,readFileSync } from 'node:fs';
import { join } from 'node:path';

import memberNotes from './notes.mjs';
const json=file=>JSON.parse(readFileSync(file,'utf8'));
export const catalog=json('docs/api.json');
// Repeated spaces separate names in the compiler manifest. Keep the
// searchable catalog and the API pages on the same set of member names.
const manifest=json('Playground/Packages/com.polyspecs.bridge/Runtime~/bindings.json');
export const bindings=Object.fromEntries(Object.entries(manifest).map(([type,names])=>
    [type,names.split(' ').filter(Boolean).join(' ')]));
const folders=['bridge','xr','samples'].map(x=>'Playground/Packages/com.polyspecs.'+x);
const sources=[];
function scan(dir){
    for(const file of readdirSync(dir,{withFileTypes:true})){
        const path=join(dir,file.name);
        if(file.isDirectory())scan(path);
        if(file.isFile()&&file.name.endsWith('.cs'))sources.push({path,body:readFileSync(path,'utf8')});
    }
}
for(const folder of folders)for(const area of ['Runtime','Editor'])scan(join(folder,area));

const clean=s=>s.replace(/\/\/\/\s*/g,' ').replace(/<see cref="([^"]+)"\s*\/>/g,'$1').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
const notes={
    Phrasebook:'Practice composing and editing accented words. Use a uGUI InputField or a UI Toolkit TextField to enter café, change it to cafés, then replace the selection with niño.',
    Breakwater:'Move three banks with a rectangular height brush, measure clearance and deliver cargo across a channel.',
    BreakwaterKey:'A spring key that tracks hover and pressure independently of the XRI groups that keep focus after a press.',
    Updraft:'Set two instruments on a balloon station and deliver to three outposts. The balloon changes mesh detail as it travels.',
    UpdraftControl:'An XRBaseInteractable that turns hand positions into five stops or a spring button. Release commits a choice and tracking loss rolls it back.',
    Instrument:'Choose the dial, rail or one of two spring buttons for an Updraft control.',
    FieldNotes:'Photograph three animated birds using a second game camera. A RawImage shows the live texture and three smaller surfaces hold the prints.',
    FieldSubject:'Follow one bird on the viewfinder. A uGUI Button accepts a pinch or direct touch and previews the name on hover.',
    Glowbrook:'Guide a frog across three baked islands. The game registers one floor and two wide navigation links. Only one link accepts new crossings at a time.',
    GlowStop:'The bridge between one world-space uGUI Button and a location on the pond. Its index selects the matching landing and hover preview.',
    PocketRail:'Steer a train between two authored clips with a shared normalized time. A Unity UI press changes the blend, so the train keeps moving forward as it switches lines.',
    FerryDesk:'Issue three boarding passes using a UIDocument, editable fields, a list of sailings and a switchable style sheet.',
    SkyDial:'Match three pairs of signals. Each custom UI Toolkit dial captures one pointer and paints in local coordinates. The progress bar reads the shared score.',
    Dial:'SkyDial.Dial is a VisualElement subclass with its own capture owner, target, needle and Painter2D drawing callback.',
    Flight:'SkyDial.Flight supplies the current link count and hint to UI Toolkit data bindings on the shared panel.',
    Glasswing:'Move two lights using independent touches or a sequence of single drags. Inspect the camera and the two target lists in the Glasswing sample.',
    PolyScreen:'Choose how an orthographic game fits into the room and whether an index fingertip can press its surface. Put this on the main camera.',
    SpecsHands:'Read joint poses in Unity world space. Check availability on each frame. A wrist enables hand tracking, and a missing tip still makes a tip query fail.',
    SpecsGesture:'Recognize a pose once after a continuous hold. Require a release before another recognition. Mask-based matching and XR Hand Shape or Pose assets share the timing fields.',
    BeaconAtlas:'Find named stations in a scrollable directory and submit three-letter codes. This sample uses a uGUI InputField, ScrollRect, linked Scrollbar and ordinary buttons.',
    PlayToLens:'Run C# in Unity and send snapshots and deltas to a development Lens. Pairing data is private to a session. Switching transports requires a matching host.',
    SpecsInput:'Read one primary pointer and press state. Use SpatialInput when a left hand, right hand and touch must act independently.',
    VisualSetup:'Create pointer graphics, joint markers and articulated hand meshes for a scene rig. Each installer returns a reference to the existing visual on repeated calls.',
    SpecsHandVisual:'Render XR Hands joints and the connecting bones. A missing joint hides every link that touches it. Estimated joints have a separate material.',
    SpecsFocus:'Use separate artwork for hover and press states on a 3D XRI target. Visual scale changes leave the target collider in place.',
    SpecsPointerVisual:'Render the hovered point and draw a beam from tracked tips during far interaction. A ring remains possible with aim-only data.',
    HandSimulation:'Submit a synthetic hand to a running Unity scene. Call Release when the simulator stops owning a hand.',
    SpecsCanvas:'Register a world-space Unity Canvas with the PolySpecs rig. Select an event camera and add a Tracked Device Graphic Raycaster.',
    SpecsSurface:'Read a recent world hit after enabling world queries on the rig. Check Available before using either vector.',
    LensBridge:'Exchange small, named messages with a local JavaScript extension. Poll the most recent inbound value with Read.',
    ArcadeBuilder:'Generate an editable Unity scene and its assets from the installed samples package. Save your active scene before using a builder.',
    PolyVolume:'Set the physical scale, placement and simulation rate for an exported scene. A single active volume controls the scene.',
    VfxBaker:'Capture selected Visual Effect Graphs as transparent planar animations in Edit Mode. Build after Busy returns false and inspect the counts for empty or failed effects.',
    EmojiFallbackMode:'Control when a build that uses TextCore system fallback includes the bundled monochrome Noto Emoji font.',
    BuildOptions:'Choose standalone, geometry-only or live operation. The package cap remains 25,000,000 bytes even when a larger budget is requested.',
    SpatialInput:'Read a pointer by source on the current frame or identify the hand that sent a touch. Tracking loss cancels active input and releases its captured target.',
    PlayInput:'Forward live input into Play Mode before interaction scripts update. Play to Lens installs this component while running.',
    Issue:'Read a diagnostic code, severity, source path and explanation. Select the matching entry in the Diagnostics tab to inspect the affected object.',
    PolyIgnore:'Exclude a GameObject and its children from the exported scene. Check references to excluded objects before building.',
    SpecsPokeDriver:'Move a stock XRI poke interactor to a tracked index tip before the interaction update. Tracking loss disables that interactor until a valid tip returns.',
    PolySpecsWindow:'Open the Unity Editor panel for analysis, export, size inspection and live preview.'
};
const extra={
    'VisualSetup.InstallSkin':'Create a 26-joint glove at the volume scale with XR Hands tracking, a skeleton driver and a mesh controller. Pass an existing folder under Assets to choose where Unity stores the mesh.',
    'VisualSetup.InstallSkins':'Install both skinned hands on the active rig. The XR menu also exposes this action as Add hand meshes.',
    'HandLab.skin':'Toggle both glove surfaces. Bones and Estimates are separate controls.',
    'HandLab.leftSkin':'Root of the left XR Hands controller, skeleton and renderer.',
    'HandLab.rightSkin':'Root of the right XR Hands controller, skeleton and renderer.',
    'BuildOptions.recordFrameIntervals':'Write elapsed intervals and bridge tick times to the Lens log in standalone development builds. Analyze one run with Tools~/frame-times.mjs. You can keep the overlay off.',
    'BuildOptions.profileFrames':'Show the measured frame rate, p95 frame time and mean bridge time. The Simulator and a physical device have separate timing results.',
    'BuildOptions.includeBuildScenes':'Bundle enabled Unity build scenes in a standalone Lens. Open the intended starting scene before analysis and export.',
    'BuildOptions.additionalScenes':'Project-relative scene paths to include in addition to the entry scene and enabled build list. Use saved scenes in Edit Mode.',
    'BuildOptions.physics3D':'Adaptive adds native PhysX for moving rigidbodies, 3D joints and selected queries. PhysX requires native libraries. Compact uses the portable contact solver.',
    'BuildReport.uninhabitedSlots':'Virtual slot IDs and methods for abstract types with no known concrete receiver in the compiled player. A call still requires a valid receiver at runtime.',
    'BuildReport.nativeImports':'Number of reachable native C entry points. Access to unmanaged memory can still require a native module when this is zero.',
    'BuildReport.physX':'True when the export selects the native PhysX library. Confirm the PhysX marker in Lens Studio to check that the runtime loaded it.',
    'BuildOptions.physics2D':'Adaptive includes Box2D when the scene needs planar dynamics. Choose Box2D to force inclusion or Compact for simple contacts without joints, effectors or manual steps.',
    'BuildOptions.screenDistance':'Panel depth in metres. Set 0 for 1.12 m or choose 0.25 to 5 m. For a touchable panel try 0.5 m.',
    'BuildOptions.screenWidth':'Panel width in metres. Zero inherits the camera setting. Set both widths to zero for automatic sizing, or override with 0.1 to 3 m.',
    'BuildOptions.screenPoke':'Allow the measured index tip to press or drag on an orthographic panel. Defaults to true. XRI Canvas interaction has separate settings.',
    'BuildOptions.screenControls':'Adaptive infers one or two sticks from movement bindings. PointerOnly keeps both hands free to point. Movement reserves the left hand. Driving adds steering and triggers. DualStick separates WASD and the arrow keys.',
    'ScreenControls.DualStick':'Pinch either stick to capture it. The two axes feed the left and right sticks of one gamepad, plus WASD and arrow keys. Open a hand to release its grip.',
    'BuildOptions.screenKeys':'Space-separated action buttons, such as Q E F5 F9. The panel can show six distinct keys. PointerOnly hides them.',
    'BuildOptions.displayAspect':'Screen width divided by height. Choose 0 for automatic or 0.1 through 10. A portrait example is 9f/16f.',
    'VfxBaker.BakeBuildScenes':'Start an asynchronous bake of the active scene and enabled build scenes.',
    'VfxBaker.Begin':'Start an Edit Mode capture. Pass the export options to include additional scenes. Check Busy, Errors and Empty before building. Set force to refresh cached frames.',
    'VfxBaker.PrepareAsync':'Await effect capture in Edit Mode before analyzing or building. Pass the same BuildOptions to select additional scenes. Cancellation or capture errors stop the await. Inspect Empty for effects with no visible frames.',
    'VfxBaker.Cancel':'Request cancellation and cleanup of the active preview capture.',
    'VfxBaker.Empty':'Count of captures without visible content. Verify the initial event and exposed parameters.',
    'VfxBaker.Errors':'Count of capture errors. Inspect the Unity Console before building.',
    'VfxBaker.Baked':'Count of new effect sheets written by the latest bake.',
    'VfxBaker.Cached':'Count of unchanged effect sheets reused during the latest bake.',
    'VfxBaker.Busy':'True while a bake is running. Wait for completion before changing scenes or exporting.',
    'VfxBaker.Status':'Current progress or final result shown in the Editor window.',
    'BuildOptions.viewportWidth':'Logical screen width in pixels, from 1 to 32,768. Use 0 for automatic sizing. The height follows the game aspect ratio.',
    'BuildOptions.viewportDpi':'A finite positive logical density for Screen.dpi, physical UI units and touch gestures in standalone builds. Use 0 for automatic density.',
    'BuildOptions.cameraFrames':'Allow local world camera streams for WebCamTexture or ARCameraManager. Off by default. Check for empty device lists and review PS526–PS528.',
    'BuildOptions.microphoneInput':'Allow Microphone.Start to capture a local mono AudioClip. Off by default. Check for unavailable input. Recording stops on pause. See PS529 and PS530.',

    'BuildOptions.deviceLanguage':'Allow Application.systemLanguage to read the local language in a standalone Lens. Defaults to false. Disabled, unrecognized or unavailable languages return SystemLanguage.Unknown. Snap marks the local language as user data.',
    'BuildOptions.trackedMotion':'Generate motion samples from the tracked headset pose. Off by default. These are estimates. Check PS510 for details.',
    'BuildOptions.locationServices':'Request precise location and a north-aligned heading for a standalone Lens. Off by default. Handle denied permission and review PS509.',
    'BuildOptions.bluetoothMotion':'With bluetoothGamepad, enable Input System gyroscope and accelerometer devices on compatible controllers. Off by default. Enable each sensor before reading.',
    'BuildOptions.bluetoothTouchpad':'With bluetoothGamepad, expose each compatible touchpad as a separate Input System touchscreen in game screen coordinates. Off by default.',
    'BuildOptions.bluetoothGamepad':'Opt in to the experimental Snap game controller API on SPECS. Defaults to false. Use a private test Lens and check PS313. In Lens Studio, inject simulation states with global.PolySpecs.setGamepad instead.',
    'BuildOptions.includeAudio':'Set false to keep clip timing and omit audio payloads. The default is true. Live audio stays in Unity.',
    'SpatialInput.TryGetSource':'Match an Enhanced Touch contact to Touch, Left or Right in a Lens or on the Play to Lens virtual touchscreen. A false result means no PolySpecs source is available. Ignore the output in that case.',
    'BuildOptions.addressableKeys':'List possible computed addresses, labels or GUIDs for local Addressables loads, separated by semicolons. If a script computes keys or enumerates locations, an empty list includes all eligible entries. Literal keys and supported Inspector references are always included.',
    'BuildOptions.webOrigins':'Space-separated exact game origins, including a port when needed. An empty list disables web access through UnityWebRequest. Local file reads are separate.',
    'BuildOptions.webAdapterOrigins':'Subset of webOrigins running the same-origin server endpoint. Use for HEAD, OPTIONS and per-hop redirect control.',
    'BuildOptions.webResponseBytes':'Maximum delivered response bytes. Zero leaves the size to the platform. The host may still buffer larger responses.',
    'BuildOptions.allowInsecureWeb':'Opt in to unencrypted HTTP on explicitly enabled origins for private tests. Requires Experimental APIs.',
    'PlayerProfile.Mobile':'Reports RuntimePlatform.Android so game code can select a touch interface. No Android operating system APIs are implied.',
    'PlayerProfile.Embedded':'Reports RuntimePlatform.EmbeddedLinuxArm64. Use this for code that distinguishes a device from a mobile application.',
    'BuildOptions.playerProfile':'Choose how Application reports its runtime platform to game code. Mobile is the default. This does not install Android or Linux services on SPECS.',
    'BuildOptions.emojiFallback':'Use WhenMissing for static labels. Choose Always for emoji in user input or downloaded text whose characters are unknown at export.',
    'EmojiFallbackMode.WhenMissing':'The default. Include Noto Emoji on native builds when it covers missing characters found during export.',
    'EmojiFallbackMode.Always':'Package Noto Emoji when the game requests TextCore system fallback, even if all the labels in the scene already have glyphs.',
    'EmojiFallbackMode.Disabled':'Skip the automatic Noto Emoji font. Supply coverage through your own font assets.',
    'BuildOptions.native':'Include the prebuilt Specs NDK module. Disable it to use the portable decoder.',
    'BuildOptions.packageId':'Lowercase reverse-DNS identifier with at least three segments. Each segment begins with a letter.',
    'BuildOptions.mode':'Defaults to Standalone. GeometryOnly drops gameplay. Live expects a paired session.',
    'BuildOptions.liveTextInput':'Include the native keyboard module when building a private live host. Turn on PlayToLens.TextInput in the editor as well.',
    'PlayToLens.TouchInput':'Enable a virtual Touchscreen for the current Unity Editor session. Leave it off when a project already handles the same hands through XR input.',
    'PlayToLens.TouchCount':'Count contacts held by the remote touchscreen before the next Input System update. Ends and cancellations release them.',
    'PlayToLens.TextInput':'Opt in to keyboard input on non-sensitive test fields for this Unity session. Rebuild your host. Forget keys clears this option.',
    'BuildOptions.pairingKey':'Private host credential. Prefer PlayToLens.BuildHost so it stays out of ordinary settings and source control.',
    'BuildOptions.budgetBytes':'Defaults to 23,000,000. The final signed file must fit the smaller of this value and MaximumBytes.',
    'BuildOptions.warningsAsErrors':'Fail on reported warnings. Strict builds skip automatic texture retries.',
    'BuildOptions.extension':'Local JavaScript file declaring polyExtension. Review the code before including it.',
    'BuildOptions.textureLimit':'Maximum image dimension before encoding. Valid range is 32 to 2048 pixels.',
    'BuildOptions.version':'Three numeric parts separated by periods. The initial value is 0.15.0.',
    'BuildOptions.endpoint':'Development WebSocket URL. Use the session tools to choose loopback, Wi-Fi or WSS.',
    'BuildOptions.lensStudio':'Path to the Lens Studio executable. On macOS, select the executable inside the app bundle.',
    'BuildReport.accepted':'True only after a final package passed policy checks. Analyze and project-only exports do not certify an SPK.',
    'BuildReport.rendererFeatures':'URP features discovered on the cameras in a standalone export. Each entry identifies a translated script, a disabled feature or an omitted pipeline effect.',
    'BuildReport.packageBytes':'Length of the whole signed SPK on disk.',
    'BuildReport.signatureVerified':'Signature and payload verified with the embedded key. Publisher identity is a separate check.',
    'BuildReport.sha256':'SHA-256 digest of the verified file. Recompute and compare after moving or signing it.',
    'BuildReport.attempts':'Number of packaging passes, including retries with smaller tracks and textures.',
    'BuildReport.debug':'Indicates development signing. Use the proper publisher identity for release.',
    'BuildReport.issues':'Warnings and errors with stable codes and affected paths.',
    'BuildReport.sourceBytes':'Unpacked project bytes. The signed artifact has a different size.',
    'SpatialPointer.Point':'Point in Unity world coordinates. Check Target before treating it as a surface hit.',
    'SpatialPointer.Ray':'World-space origin and normalized direction for targeting.',
    'SpatialPointer.Strength':'Analog pressure or pinch strength from zero to one.',
    'SpatialPointer.Viewport':'Normalized camera coordinates with the origin at bottom left.',
    'SpatialPointer.Canceled':'True when this interaction was interrupted by cancellation or tracking loss.',
    'SpecsHands.AllJoints':'All 26 low-order bits set. Mask indices follow HandJoint.',
    'SpecsHands.JointCount':'The number of pose slots per hand including the palm and wrist.',
    'SpecsHands.IsEstimated':'Query the provider’s estimate mask before treating this point as a tracked landmark.',
    'SpecsHands.IsTracked':'True when the wrist is valid for a left or right hand.',
    'SpecsHands.Lost':'Clear the validity and estimate masks of one hand.',
    'SpecsGesture.holdSeconds':'Minimum matching time, in unscaled seconds, before entering.',
    'SpecsGesture.releaseSeconds':'Minimum mismatch time before exit. A lost hand exits immediately.',
    'SpecsGesture.extended':'Required straight fingers. Unspecified fingers are free.',
    'SpecsGesture.curled':'Required folded fingers. Avoid overlapping the extended mask.',
    'SpecsGesture.entered':'Invoked once after the candidate has satisfied the hold.',
    'SpecsGesture.exited':'Invoked when a recognized gesture ends or the component is disabled.',
    'SpecsGesture.Recognized':'Current latched gesture state. Use HoldProgress to display a pending match.',
    'SpecsInteractor.directRadius':'Radius in Unity world units for proximity targeting.',
    'SpecsInteractor.pokeRadius':'Index contact threshold for a direct press.',
    'SpecsInteractor.rayDistance':'Maximum targeting range in Unity world units.',
    'SpecsInteractor.physicsMask':'Filter colliders by Unity physics layer before applying XRI interaction rules.',
    'SpecsInteractor.targeting':'Choose near and far, direct, ray or poke targeting for this pointer.',
    'SpecsInteractor.source':'Bind this pointer to a hand or the touch slot.',
    'SpecsSurface.Available':'A hit must have arrived within the last quarter second.',
    'SpecsSurface.Point':'Latest hit in Unity world space.',
    'SpecsSurface.Normal':'Surface normal for orienting content at the hit.',
    'PolyHands.worldQueries':'Enable optional standalone surface queries. Hardware support and permissions apply.',
    'HandSimulation.joints':'Bit mask of valid joint indices. Clear bit 10 to simulate loss of the index tip.',
    'HandSimulation.depth':'Distance from the camera to the fingertip plane in Unity units.',
    'HandSimulation.direct':'When enabled, place the tip at the target. Ray mode keeps the hand near the viewer.',
    'SpecsUIFeedback.minimumPress':'Minimum visible contact pulse in seconds, including same-frame down and up.',
    'TargetMode.NearAndFar':'Prefer nearby controls while preserving a ray to distant targets.'
};
const comment=/((?:^[ \t]*\/\/\/[^\n]*\n)+)(?:\s*\[[^\]]*\]\s*)*\s*public\s+([^\n{;=]+)/gm;
const descriptions=new Map();
for(const t of catalog.types){
    const typed=sources.filter(src=>new RegExp('\\b(?:class|struct|enum|interface)\\s+'+t.name+'\\b').test(src.body));
    const found={};
    for(const src of typed){
        for(const [,raw,decl] of src.body.matchAll(comment)){
            const name=decl.match(/\b(?:class|struct|enum|interface)\s+(\w+)/)?.[1]||decl.split('(')[0].trim().split(/\s+/).at(-1);
            if(name)found[name]=clean(raw);
        }
    }
    t.editor=t.assembly.endsWith('.Editor');
    t.example=t.assembly.startsWith('PolySpecs.Arcade');
    t.description=notes[t.name]||found[t.name]||'Public '+t.family+' in '+t.ns+'.';
    t.source=typed.map(s=>s.path.replace('Playground/Packages/',''));
    const file=typed.find(s=>s.path.endsWith('/'+t.name+'.cs'))??typed[0];
    const declaration=file?.body.search(new RegExp('\\b(?:class|struct|enum|interface)\\s+'+t.name+'\\b'));
    if(!file||declaration<0)throw Error('Missing source for '+t.name);
    const line=file.body.slice(0,declaration).split('\n').length;
    t.github='https://github.com/sherbondy/unity-polyspecs/blob/main/'+file.path+'#L'+line;
    t.keys=(bindings[t.ns+'.'+t.name]||'').split(' ').filter(Boolean);
    const ids=new Map();
    for(const member of t.members){
        const i=ids.get(member.name)||0;ids.set(member.name,i+1);
        member.id=member.name+(i>0?'-'+(i+1):'');
        member.note=extra[t.name+'.'+member.name]||member.tip||found[member.name]||memberNotes[t.name+'.'+member.name]||'';
        member.mapped=t.keys.filter(key=>key===member.name||key.replace(/^(get_|set_|add_|remove_)/,'')===member.name);
    }
    descriptions.set(t.name,t.description);
}
export const summaries=descriptions;
export const apiGroups=[
    ['Runtime','PolySpecs'],['XR interaction','PolySpecs.XR'],['XR visuals','PolySpecs.XR.Visuals'],
    ['Editor','PolySpecs.Editor'],['XR tools','PolySpecs.XR.Editor'],['Sample games','PolySpecs.Arcade'],['Scene builders','PolySpecs.Arcade.Editor']
].map(([name,asm])=>[name,catalog.types.filter(t=>t.assembly===asm)]);
export const apiPath=name=>'/api/'+name.toLowerCase()+'/';
export const hooks=readFileSync('Playground/Packages/com.polyspecs.bridge/Editor/ScriptCompiler.cs','utf8')
    .match(/string\[\] Hooks\s*=\s*\{([^}]+)\}/)[1].match(/[A-Za-z0-9_]+/g);
export const diagnosticIds=[...new Set(sources.flatMap(s=>s.body.match(/PS\d{3}/g)||[]))].sort();
