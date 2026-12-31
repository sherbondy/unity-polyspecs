// Context that cannot be inferred from C# signatures or Inspector tooltips.
const notes=Object.create(null);
describe('Phrasebook',{
    Drafts:'Counts nonempty IME composition events since reset. A keyboard can commit a complete word without reporting a draft.',
    Edits:'Counts value changes reported by the field. A reset clears the text silently and sets the counter to zero.',
    Stage:'Number of prompts completed. At three, the next press resets the exercise.',
    Submit:'Check the word once composition finishes. Accepts accented letters and their equivalent combining sequences. Call again after the last prompt to reset.',
    entry:'Assign the uGUI InputField for a canvas. Leave this empty to use the panel.',
    goal:'Canvas label that shows the word to enter or edit.',
    hint:'Canvas label for composition state and feedback on the last attempt.',
    next:'Text on the canvas button. Changes from Check to Reset after the third prompt.',
    panel:'UI Toolkit document containing Phrase, Prompt, Feedback and Send. Used when entry is empty.',
    send:'Canvas button that calls Submit. The sample connects its click listener on enable.'
});
function describe(type,members){
    for(const [name,description] of Object.entries(members)){
        const key=type+'.'+name;
        if(notes[key])throw Error('Duplicate member description '+key);
        notes[key]=description;
    }
}
export default notes;

describe('AudioEncoding',{
    Adaptive:'Start at up to 48 kHz with stereo. When the signed package is too large, retry smaller tracks before reducing texture resolution if the saving can close the gap.',
    Balanced:'Keep stereo at up to 24 kHz. Try Vorbis for tracks at least one eighth of a second long.',
    Compact:'Mix ordinary tracks to mono at up to 24 kHz. Script-readable float data keeps its sample layout.',
    Pcm:'Keep ordinary tracks in 16-bit PCM at up to 48 kHz. Check the signed size before adding long clips.'
});

describe('Fingers',{
    None:'An empty mask. Use it when a rule places no requirement on a set of fingers.',
    All:'All five digits. Combine individual flags with bitwise OR to test a subset.',
    Thumb:'Bit 0. Use with an index distance check when testing pinch shapes.',
    Index:'Bit 1. A common requirement for pointing and poke poses.',
    Middle:'Bit 2. Combine with Index to test a two-finger pose.',
    Ring:'Bit 3. Put this in the curled mask to distinguish a V from an open hand.',
    Little:'Bit 4. This is the pinky finger.'
});
describe('HandJoint',{
    Wrist:'Base of the tracked hand. Losing this joint invalidates hand tracking for the frame.',
    Palm:'Estimated palm centre. Check IsEstimated when using this joint to orient a tool.',
    ThumbMetacarpal:'Base joint of the thumb near the wrist.',
    ThumbProximal:'Thumb knuckle between the metacarpal and the proximal phalanx.',
    ThumbDistal:'Last bending joint before the tip of the thumb.',
    ThumbTip:'End of the thumb. Query this pose and IndexTip in the same frame for a pinch.'
});
for(const digit of ['Index','Middle','Ring','Little']){
    const finger=digit.toLowerCase()+' finger';
    describe('HandJoint',{
        [digit+'Metacarpal']:'Base of the '+finger+' near the wrist. Estimated from the tracked palm geometry.',
        [digit+'Proximal']:'Knuckle where the '+finger+' meets the palm.',
        [digit+'Intermediate']:'Middle bending joint of the '+finger+'.',
        [digit+'Distal']:'Last bending joint before the tip of the '+finger+'.',
        [digit+'Tip']:'End of the '+finger+'.'+(digit==='Index'?' The poke driver places its attach transform here.':'')
    });
}
describe('SpatialMode',{
    Direct:'Choose an object within the hand’s proximity volume.',
    Poke:'Press using a fingertip moving through the target’s contact region.',
    Ray:'Point along the tracked aim ray to reach a distant surface.',
    Touch:'Use a screen position from a mouse, touch or simulated pointer.'
});
describe('SpatialSource',{
    Touch:'Screen pointer in slot 0. It has a separate capture from both hands.',
    Left:'The wearer’s left hand, assigned to slot 1.',
    Right:'The wearer’s right hand, assigned to slot 2.'
});
describe('SpatialPointer',{
    Down:'The press began on this frame. Use this edge for a one-shot action.',
    Held:'True while the source is pressing. Use Captured to keep a drag with its original target.',
    Mode:'How this pointer is targeting the scene. The same source can switch between contact and ray targeting.',
    Rotation:'World-space orientation supplied with the pointer pose.',
    Source:'Input slot that owns the press and its capture.',
    Tracked:'The pointer has a valid sample. Individual finger joints have their own validity checks.',
    Up:'The press ended on this frame. Check Canceled before committing a drop.'
});
describe('SpecsSurface',{Clear:'Invalidate the last surface hit and reset its point and normal.'});
describe('BuildMode',{
    GeometryOnly:'Export the visual scene for layout checks without running translated gameplay.',
    Live:'Build a paired host for Unity Play Mode. Keep its endpoint and pairing data private.',
    Standalone:'Compile supported gameplay and referenced content into a Lens that runs without the Unity host.'
});
describe('ScriptTarget',{
    Android:'Compile the UNITY_ANDROID branch of game and package scripts. Install Android Build Support for this Editor version. Asset preparation uses the active target. Choose the Mobile player profile if the script also checks Application.platform.',
    Active:'Compile with the player defines for the active build target. Use this for the same C# branches as the current project.',
    Linux64:'Compile the StandaloneLinux64 branches without changing the active target. Check platform-specific asset preparation when PS463 appears.'
});
describe('BuildOptions',{
    scriptTarget:'Select player defines for managed scripts. Unity build callbacks keep using the active project target.',
    pointCloudConfidence:'Request experimental confidence values for AR point clouds in a private preview. Check that the confidence array is available before reading it. Leave this off for distribution. The batch option is -polyPointCloudConfidence true.',
    extraScriptingDefines:'Add project features to the player compile and Unity build callbacks. Pass one C# symbol per entry. This leaves the Editor project unchanged.',
    MaximumBytes:'Hard ceiling of 25,000,000 bytes for the final signed package. The default working budget is smaller.'});
describe('BuildReport',{
    emittedDeclarations:'Maps public CLR declarations to the indices of their emitted method bodies. Use the runtime trace to see which bodies actually ran.',
    playerRankedScripts:'Script components matched to the serialized player for callback ordering at equal priority.',
    sceneRankedScripts:'Scripts ordered by saved scene and prefab identities. Scripts matched to a prepared player are counted separately.',
    sceneRankedPhysics:'Physics components ordered from saved scenes and prefab instances. A complete 2D scene uses a single registration order for all bodies, colliders and joints.',
    playerRankedPhysics:'Physics registrations matched to the serialized player to preserve the order of body and shape creation.',
    pluginSha256:'SHA-256 digest of the device plugin library. Compare it with the expected binary when using native imports.',
    Failed:'True when at least one issue has error severity. Check accepted separately before distributing a package.',
    assets:'Asset names and size estimates sorted by key. Use the largest entries to choose textures or meshes to simplify.',
    budgetBytes:'Effective budget in decimal bytes after clamping the requested build limit.',
    meshes:'Number of mesh resources counted by the exporter. Instances can share a resource.',
    methods:'Translated method count. This includes reachable helper methods in the compiled program.',
    mode:'Build mode used when the report was produced.',
    nativeBytes:'Packaged native library bytes. Check physX for 3D and nativePlanar for 2D physics.',
    nativePlanar:'The package contains native Box2D. Check the Preview log to see whether this world is running the native or script solver.',
    playerTarget:'Target that supplied the player defines for C# compilation. Check this against the branches you expect to run in the Lens.',
    objects:'Exported scene and prefab object count. Runtime instantiation can increase the active count.',
    packageId:'Reverse-DNS identifier checked against the built Lens.',
    payloadBytes:'Size of the package payload checked by the verifier. Use packageBytes for the final size gate.',
    scene:'Name of the starting Unity scene.',
    scripts:'Number of script components counted during scene compilation.',
    signingKeySha256:'SHA-256 fingerprint of the signing public key. Compare with a separately trusted publisher fingerprint.',
    textureLimit:'Final maximum texture dimension in pixels. An automatic fit retry can reduce it.',
    textures:'Number of texture resources recorded during export.',
    triangles:'Triangles counted while exporting mesh resources. Instancing and runtime geometry affect the actual frame.',
    unity:'Unity Editor version that generated this report.'
});
describe('Issue',{
    code:'Stable diagnostic code. Search for this value in the diagnostics guide.',
    message:'Explanation and suggested action from the compiler or package verifier.',
    path:'Scene hierarchy, asset or build stage responsible for the diagnostic.',
    severity:'An error blocks acceptance. Warnings can also block builds with warningsAsErrors enabled.'
});
describe('PhysicsBackend2D',{
    Adaptive:'Select Box2D for scenes that require planar dynamics and the smaller contact path for simpler scenes.',
    Accelerated:'Load the native 2D solver and retain script Box2D for fallback. Requires native modules.',
    Box2D:'Always include the planar rigid body and joint solver. Useful for runtime-created mechanisms.',
    Compact:'Limit planar physics to simple contacts and triggers. The exporter rejects unsupported joint and effector workloads.'
});
describe('PhysicsBackend3D',{
    Adaptive:'Use native PhysX for detected 3D dynamics when native code is enabled. Check the resulting report.',
    Compact:'Use the portable solver for simple contacts, queries and triggers.',
    PhysX:'Require the native CPU solver. Launch the Simulator to load the Mac library.'
});
describe('ScreenControls',{
    Adaptive:'Infer pointer and movement controls from the project’s input mappings.',
    Movement:'Reserve the left hand for movement. Use the right hand to point at the panel.',
    Driving:'Pinch and drag horizontally to steer, up to accelerate and down to brake. Steering stays independent of throttle. Use the other hand for menu choices.',
    PointerOnly:'Keep both hands available for pointing. Hide the movement and action buttons.'
});
describe('JointDistance',{
    first:'First endpoint on the selected hand.',
    second:'Second endpoint on that same hand.',
    minimum:'Inclusive lower distance in Unity world units.',
    maximum:'Inclusive upper distance. Keep this at least as large as minimum.',
    Matches:'Return true when both poses exist and their world-space separation is inside the interval.'
});
describe('SpecsGesture',{
    minPinch:'Smallest pinch strength that qualifies, from 0 to 1.',
    maxPinch:'Largest pinch strength that qualifies. Lower this to require an open pinch.',
    source:'Hand slot to evaluate. Choose Left or Right for joint-based tests.',
    tolerance:'An extended finger may curl up to this fraction. A curled finger must reach one minus this fraction.'
});
describe('SpecsHandProvider',{
    Start:'Provider lifecycle hook. The subsystem starts the XR Hands updater.',
    Stop:'Provider lifecycle hook. The subsystem stops the updater.',
    Destroy:'Provider teardown hook. The subsystem owns the update loop and device cleanup.',
    GetHandLayout:'Mark the first 26 XR Hands slots as supported. Check each joint’s tracking state for the current frame.',
    TryUpdateHands:'Write both hands in tracking space and return flags for the root poses and joint arrays that were updated.',
    canSurfaceCommonPoseData:'The provider implements the common hand pose queries. Each query still reports its own validity.',
    TryGetAimActivateValue:'Read the same strength as the pinch channel for aim activation.',
    TryGetAimActivatedState:'Read the held pinch state used to activate the aim ray.',
    TryGetAimPose:'Return the tracked ray origin and an orientation along its direction in tracking space.',
    TryGetGraspFirmState:'Report a firm grasp when all four non-thumb curls are valid and their mean exceeds 0.7.',
    TryGetGraspValue:'Average index through little finger curl. Fails if a required joint is unavailable.',
    TryGetGripPose:'Read the tracking-space palm pose. The palm is estimated on SPECS.',
    TryGetPinchPose:'Place the pose halfway between index and thumb tips with the index orientation. Both tips must be valid.',
    TryGetPinchTouchedState:'Read whether the tracked pointer holds a pinch. A false return means the source is unavailable.',
    TryGetPinchValue:'Read the normalized strength from the hand’s tracked pointer.',
    TryGetPokePose:'Read the tracking-space index tip for near contact.'
});
describe('SpecsHandSubsystem',{Id:'Descriptor identifier PolySpecs-Hands. Use it to distinguish this provider in a subsystem list.'});
describe('SpecsHandsLoader',{
    Initialize:'Create the PolySpecs hand subsystem. Returns false if a matching descriptor cannot be loaded.',
    Start:'Start the loaded hand subsystem and its update loop.',
    Stop:'Stop hand updates while keeping the subsystem available for restart.',
    Deinitialize:'Destroy the loaded hand subsystem and release the loader’s reference.'
});
describe('SpecsInteractor',{
    CanSelect:'Keep a current selection on its original target, then apply the base XRI selection rules.',
    GetActivateTargets:'Replace the result list with the current activation target when available.',
    GetValidTargets:'Replace the result list with the current target if its transform is still valid.',
    ProcessInteractor:'Process the normal XRI phase and update activation input during the Dynamic phase.',
    isHoverActive:'Require tracking, no cancellation and a valid base hover state.',
    isSelectActive:'True for an active, tracked press that has not been canceled.'
});
describe('TargetMode',{
    DirectOnly:'Limit targeting to nearby interactables within the direct radius.',
    PokeOnly:'Use index contact to press a target in reach.',
    RayOnly:'Use aim-ray targeting even when a nearer direct target is available.'
});
describe('HandSimulation',{
    curled:'Mask of folded fingers in this simulated pose.',
    euler:'Rotation of the simulated hand in Euler degrees.',
    pinch:'Simulated pinch input. Use it to exercise press and release.',
    side:'Which hand slot receives the generated pose.',
    tracked:'Turn off to simulate the hand leaving view.',
    viewport:'Normalized position in the camera view with the origin at bottom left.'
});

describe('VisualSetup',{
    InstallAll:'Add pointer visuals to each non-touch SpecsInteractor in the active scene, including inactive rigs.',
    InstallSkeletons:'Set up the hand rig and install a joint-and-bone visual for each hand in the active scene.'
});
describe('SpecsFocus',{
    target:'XRI interactable whose hover and selection drive this effect.',
    caption:'Optional TextMesh. The component restores its starting colour and scale when disabled.',
    hoverArt:'Decoration shown as a pointer enters the target. Keep it separate from the hit collider.',
    pressedArt:'Decoration animated during selection and the minimum press pulse.',
    hoverScale:'Caption scale relative to its initial size while the target is hovered.',
    pressedScale:'Caption scale during a press. A value below 1 makes the label recede.',
    hoverTint:'Caption colour for a hovered control.',
    pressedTint:'Caption colour for a pressed control.'
});
describe('SpecsHandVisual',{
    provider:'PolyHands rig that supplies the tracked hand.',
    handedness:'Choose which XR hand to draw. Install one visual per side.',
    trackingOrigin:'Reference transform for converting XR hand poses to scene coordinates.',
    joints:'Array of 26 marker transforms in HandJoint order. A missing pose hides its marker.',
    bones:'Array of 28 links across the fingers, wrist and palm. A link needs two valid endpoints.',
    markers:'One renderer per joint. The visual changes material when a joint changes estimation state.',
    inferred:'Material for estimated landmarks such as the palm.',
    measured:'Material for directly tracked landmarks.',
    showBones:'Show the line segments between available joints.',
    showJoints:'Show the marker at each available joint.',
    showEstimates:'Include inferred joints in the skeleton display. Turn off to inspect raw coverage.',
    thickness:'Multiplier for joint and link size. The Inspector range is 0.25 to 3.'
});
describe('SpecsPointerVisual',{
    Direct:'True during close-range interaction, including a fingertip over a UI target.',
    Pressed:'The associated interactor reports an active press.',
    interactor:'Input source for the pointer’s selection, target and contact mode.',
    art:'Parent transform of the pointer graphics. A tracking loss hides this group.',
    beam:'Transform spanning the measured hand origin and the reticle.',
    beamWidth:'Base beam width in scene units. Tune this for the scale of the interaction rig.',
    reticle:'Transform positioned at the current aim or contact point.',
    dot:'Centre marker. Its scale changes between free aim, hover and press.',
    thumb:'Marker positioned at a valid thumb tip.',
    index:'Marker for a tracked index tip. In direct mode the reticle marks the contact.',
    ring:'Renderer around the aim point. Its material communicates focus and press state.',
    core:'Renderer for the contrasting centre of the reticle.',
    shaft:'Renderer for the far interaction beam.',
    showBeam:'Show a beam for far targets when the hand provides a valid origin.',
    showFingertips:'Draw the available fingertip markers.',
    showRing:'Show the reticle at the target or idle depth.',
    hover:'Reticle material used on a valid target.',
    idle:'Reticle material used while pointing into empty space.',
    pressed:'Reticle material used during selection.',
    rayHover:'Beam material while pointing at a target.',
    rayIdle:'Beam material when the ray misses.',
    rayPressed:'Beam material during selection.'
});
describe('SpecsUIFeedback',{
    FocusAmount:'Animated hover amount. Read it to synchronize other artwork with the outline.',
    PressAmount:'Animated compression amount, including the short pulse after a quick press.',
    Hovered:'True while at least one pointer is over the control.',
    Pressed:'True while at least one pointer remains down.',
    OnPointerEnter:'Register another pointer hovering over this control.',
    OnPointerExit:'Remove one hover. A second hand can keep the control highlighted.',
    OnPointerDown:'Register a press and start the minimum visible press pulse.',
    OnPointerUp:'Release one press. The compressed appearance can persist until the pulse finishes.',
    accents:'Graphics tinted with the control’s hover and press colours.',
    focusColor:'Accent colour while a pointer hovers over the control.',
    pressColor:'Accent colour during a press.',
    outline:'Animated decorative rectangle. Give the actual control a stable raycast region.',
    target:'Unity UI Selectable whose interactable state gates the feedback.'
});
describe('DuskRally',{
    chassis:'Dynamic body carrying the shell and both WheelJoint2D components.',
    front:'Front tire body. This tire must contact the road to count a stop.',
    rear:'Rear tire body. Parking requires contact on both wheels at the same time.',
    frontAxle:'Front joint on the chassis. Edit the suspension here and on rearAxle.',
    rearAxle:'Rear joint on the chassis. Shares the front motor command.',
    road:'EdgeCollider2D following the road profile drawn on the background.',
    wheelBase:'Distance between wheel centres in local scene units at reset.',
    clearance:'Vertical offset from the chassis origin down to each axle at reset.',
    home:'Starting position of the chassis in the simulation plane.',
    motorSpeed:'Forward motor speed magnitude in degrees per second. Reverse uses 72 percent of it.',
    parkingRadius:'Maximum horizontal centre offset for a valid stop, in scene units.',
    dwell:'Required uninterrupted settling time in seconds.',
    clock:'Elapsed fixed-step time in seconds since the first driving command.',
    parked:'Current continuous settling time in seconds. Cleared when a tire leaves the road or the buggy moves.',
    inZone:'The chassis is close enough to the current station. Speed and tire contacts still gate the stamp.',
    best:'Fastest completed time rounded up to tenths of a second. Zero means the player has no record.',
    finished:'True once every checkpoint has a stamp.',
    started:'True after the first forward or reverse command and until restart.',
    direction:'Latched gear. Use SetDrive to change the gear and both motors together.',
    station:'Zero-based target index. Equals the station count after the last stop.',
    stops:'Station transforms in route order. Their X and Y positions define the parking tests.',
    lamps:'Illuminated strip and lamps at the next station.',
    stamps:'Mint markers for the completed stations, in route order.',
    modeLights:'Active gear indicators in reverse, brake and drive order.',
    pointer:'Animated marker above the next checkpoint.',
    progress:'Bar that fills while the parking conditions remain true.',
    prompt:'Current driving, recovery or finish instruction.',
    score:'Label showing completed stops and the route length.',
    timeLabel:'Displayed elapsed time in seconds.',
    driveLabel:'Caption that changes from Drive to Again at the finish.',
    drive:'XRI control for forward motion or restarting a finished run.',
    brake:'XRI control that sets both motor speeds to zero and holds the brake.',
    reverse:'XRI control for backing up after an overshoot.',
    reset:'XRI control that returns the buggy to the start while retaining the best time.'
});

describe('PortCargo',{crane:'Owning PortShift controller that receives this crate’s contact notifications.'});
describe('PortShift',{
    aligned:'True when the predicted landing is inside the guide tolerance. Actual contact decides the score.',
    arrow:'Arrow renderer that indicates the current drop prediction.',
    attempts:'Number of accepted drops, including misses.',
    button:'Release button caption. Shows when a new crate is ready.',
    caption:'Dock number, predicted alignment or delivery result.',
    cargo:'Falling rigid body. A temporary fixed joint secures it to the hook until release.',
    clack:'Mechanical release sound effect.',
    complete:'All three deliveries have reached the right docks.',
    count:'Number of successful deliveries this run.',
    delivered:'Completed load visuals, shown after each successful drop.',
    docks:'Collider references used to verify where a crate lands.',
    falling:'True while the released cargo is in flight. Further drops are ignored.',
    foot:'Renderer at the projected landing point.',
    guide:'Transform placed at the predicted horizontal landing position.',
    hinge:'Joint connecting the suspended hook to the moving trolley.',
    land:'Sound effect for a delivery.',
    markers:'Target indicators that identify the next dock.',
    output:'Audio source for release, delivery and miss effects.',
    pendant:'Dynamic hook body suspended from the hinge.',
    ready:'Guide material when a release is predicted to land on target.',
    release:'XRI control for dropping the current load or playing again.',
    reset:'XRI control that restores the initial load and clears the attempt counter.',
    score:'Completed deliveries out of three.',
    slip:'Sound effect for an unsuccessful drop.',
    trolley:'Moving rigid body that drives the crane along the rail.',
    wait:'Guide material when the predicted landing is outside the suggested window.',
    wheel:'Decorative wheel rotated by the horizontal motion of the trolley.'
});
describe('BeaconAtlas',{
    Choose:'Copy the code at a valid zero-based chart row into the entry field during play.',
    ResetAtlas:'Clear the route and return the chart and entry field to their starting state.',
    Transmit:'Submit the current code or restart a completed route. An incorrect code increments misses.',
    action:'Button caption that switches between Send and Replay.',
    active:'Stamp colour for a station already linked.',
    chart:'ScrollRect containing the directory of stations and three-letter codes.',
    codes:'Three-letter strings ordered to match names.',
    complete:'True after the final station accepts its code.',
    entry:'Single code input field. The chart and keyboard write to the same field.',
    idle:'Stamp colour for stations still to reach.',
    island:'Island model animated while the chart is open.',
    lights:'Station light objects enabled as the player progresses.',
    linked:'Number of completed transmissions. Also selects the next index in stations.',
    markers:'Indicators identifying the active station on the island.',
    misses:'Number of incorrect transmissions during this run.',
    names:'Station names in directory order.',
    paper:'Neutral status text colour.',
    prompt:'Name of the next station to locate.',
    send:'Button that submits a code and starts a new run after completion.',
    stamps:'One progress image per required transmission.',
    stations:'Ordered directory indices for the route. Each index addresses names and codes.',
    status:'Instructions and response to the most recent code.',
    step:'Completed transmission count and route length.',
    sweep:'Rotating visual attached to the beacon.',
    warning:'Status text colour for an incorrect code.'
});
describe('HandLab',{
    action:'Caption with the current number of completed button contacts.',
    entered:'Number of pointer enter notifications received by the feedback listeners.',
    estimates:'Toggle for inferred joints. Compare joint counts with the raw measured landmarks.',
    exited:'Number of pointer exit notifications received by the feedback listeners.',
    feedback:'Text describing the latest hover or contact.',
    gate:'XRI button that toggles right-hand UI interaction.',
    gateLabel:'Shows whether the right poke interactor is allowed to interact with UI.',
    left:'Left debug skeleton visual.',
    leftLabel:'Left tracked and estimated joint counts.',
    leftPoke:'Left XRPokeInteractor. It can operate the Canvas while right-hand UI is disabled.',
    level:'Skeleton thickness displayed as a percentage.',
    pad:'Unity UI button that counts completed presses.',
    reset:'XRI button that restores the lab’s default controls.',
    right:'Right debug skeleton visual.',
    rightLabel:'Right tracked and estimated joint counts.',
    rightPoke:'Right XRPokeInteractor. The gate changes its enableUIInteraction setting.',
    taps:'Completed presses on the count pad.',
    thickness:'Slider that adjusts the size of the skeleton markers and links.',
    wires:'Toggle for the skeleton display.'
});
describe('CloudPost',{
    amber:'Status colour while the airship is in flight.',
    clouds:'Cloud layer moved by the scene controller.',
    complete:'True when all four waybills have been delivered.',
    coral:'Status colour for a rejected dispatch.',
    delivered:'Count of completed deliveries. Also indexes the current waybill.',
    departure:'Takeoff sound effect.',
    fanfare:'Completion sound effect for the fourth delivery.',
    inFlight:'True during the departure sequence. Wait for arrival before dispatching the next waybill.',
    indicator:'Number of deliveries completed out of four.',
    ink:'Dark palette colour exposed by the sample.',
    lamps:'Text showing the selected lamp state.',
    lampsOn:'Airship lamp visuals controlled by the lighting toggle.',
    level:'Slider for the integer flight level.',
    levels:'Requested flight level for each waybill, in delivery order.',
    lights:'Toggle for turning the lamps on and off.',
    mistakes:'Number of dispatch attempts that required a correction.',
    names:'Destination names in dropdown order.',
    night:'Required lamp state per waybill. True means lights on.',
    number:'Label showing the current slider level.',
    parcel:'Package transform animated during dispatch.',
    pearl:'Neutral text and pending stamp colour.',
    propeller:'Spinning part of the airship.',
    request:'Requested destination, flight level and lamp state.',
    route:'Dropdown used to select a destination.',
    routes:'Destination index for each waybill. Each value refers to a row in names.',
    sea:'Colour for ready status and completed delivery stamps.',
    selectTone:'Selection feedback effect.',
    send:'Button used to dispatch the current shipment.',
    sendText:'Caption for dispatch, flight or replay.',
    ship:'Transform moved by the departure sequence.',
    speaker:'Audio source for control feedback and flight effects.',
    stamps:'One progress image per waybill.',
    status:'Validation message, flight status or final result.',
    title:'Header that switches to the delivered state after the last arrival.',
    wrongTone:'Sound effect when the selected settings do not match the waybill.'
});

describe('OrbitFoundry',{
    beacons:'Dock indicators active when their matching planets are seated.',
    complete:'Sound effect when all three sockets are occupied.',
    docks:'XRI sockets that accept matching planets.',
    filled:'Number of currently occupied matching docks.',
    grabs:'Count of planet grabs during the run.',
    guide:'XRI control that toggles the dotted paths.',
    halos:'Focus graphics that help identify the targeted planet.',
    handCue:'Right-hand tracking and gesture guidance.',
    help:'Show paths or Hide paths caption on the guide button.',
    hold:'Progress bar displayed while a right-hand V is being recognized.',
    homes:'Initial poses used to return each planet to its starting position.',
    output:'Audio source for selection and docking effects.',
    planets:'Grab interactables in the same order as their matching homes and docks.',
    pulse:'Amount of the temporary score highlight. Decays toward zero each frame.',
    reset:'XRI button for restoring the initial planet positions.',
    rotors:'Transforms used for decorative orbital rotation.',
    routes:'Parent of the dotted guides from the planets toward their sockets.',
    score:'Text showing the number of matching placements out of three.',
    select:'Feedback sound for a grab or guide change.',
    snap:'Feedback sound when a planet docks before the final placement.',
    status:'Current instruction, gesture progress hint or completion message.',
    vSign:'Right-hand gesture bound to the same path toggle as the guide control.',
    won:'True when the three planets are seated correctly.'
});
describe('LanternTrail',{
    audioOut:'Audio source for movement, feedback and reset effects.',
    beats:'Accumulated value of Footfall animation events.',
    bell:'Feedback effect when the player returns home.',
    choices:'XRI targets for the pairs of sun and moon lanterns.',
    companion:'XRI target on the travelling companion. Select it to trigger its response.',
    finish:'Sound effect at the end of a successful trail.',
    friend:'Animator controlling the rigged companion.',
    hearts:'Remaining lives shown after each incorrect choice.',
    highlights:'Lighted decorations used by hover feedback and the timed hint.',
    hintButton:'XRI control that briefly highlights a valid destination.',
    icons:'Transforms of the animated lantern symbols.',
    isMoon:'Per-choice symbol flag. True means moon and false means sun.',
    jump:'Sound effect for the start of a leap.',
    lanterns:'Lit lantern objects marking the chosen landing in the current column.',
    leaping:'True while the traveller is moving. Further choices wait until landing.',
    light:'Sound effect associated with lighting a lantern.',
    misses:'Incorrect choices on this trip.',
    moon:'Moon prompt shown when the next choice requires a moon.',
    over:'The trail has ended. Use Home to return to the first choice.',
    progress:'Text showing progress along the trail.',
    resetButton:'XRI control to start a new trip.',
    resetLabel:'Caption for the reset control.',
    sequence:'Required symbol at each step, in travel order.',
    start:'Starting marker shown at step zero.',
    status:'Current trail instruction or outcome.',
    step:'Number of completed landings. Also the next entry in sequence.',
    sun:'Sun prompt shown when the next choice requires a sun.',
    travel:'Normalized progress through the current 0.72-second leap.',
    traveler:'Transform moved along the arc between lanterns.',
    view:'Camera transform that follows the traveller.',
    wrong:'Sound effect for an incorrect symbol.'
});
describe('PrismRelay',{
    Begin:'Start a 30-second run with zero points, no mistakes and a target at 90 degrees.',
    Strike:'Start an idle game or compare the hand angle with the gate. Hits advance the target. Misses consume lives.',
    angle:'Current angle of the rotating pointer in degrees.',
    audioOut:'Audio source for hit, miss and finish effects.',
    badge:'Label for the best score stored on this installation.',
    core:'Central element animated by the feedback pulse.',
    ended:'True after the circuit ends, including a timeout or exhausted lives.',
    finish:'Sound effect when the final socket fills.',
    gate:'Transform identifying the angular target.',
    hand:'Dial pointer transform rotated around local Z.',
    hint:'Current input instruction, retry prompt or success message.',
    hit:'Feedback effect for a successful strike.',
    lives:'Indicators that disappear after missed strikes. Their count sets the mistake limit.',
    miss:'Feedback effect when the strike falls outside the gate.',
    mistakes:'Misses during the current run.',
    playing:'True while the clock is counting down and strikes can score.',
    points:'Sockets filled in the active run.',
    pulse:'Signed feedback amount. Positive values mark hits and negative values mark misses.',
    record:'Highest points stored in PlayerPrefs under prism.best.',
    score:'Current points and total sockets.',
    sockets:'Progress graphics. Filling the last socket ends the run.',
    sparks:'Decorative transforms animated around the dial.',
    speed:'Starting speed in degrees per second. Each point adds another 16 degrees per second.',
    target:'Centre angle of the current gate in degrees.',
    timer:'Time left in seconds.',
    window:'Maximum absolute angle difference in degrees that scores a hit.'
});
describe('SignalGarden',{
    demonstrating:'True while the garden plays back the pattern.',
    echo:'XRI control that begins the demonstration.',
    echoText:'Caption for the pattern or replay control.',
    flowers:'Flower transforms animated when the corresponding target is activated.',
    grounded:'True once the stage has been placed at a surface hit.',
    hands:'Rig supplying hand tracking and optional surface queries.',
    left:'Text showing joint coverage and pinch strength for the left hand.',
    leftHand:'Left skeleton visual used for tracking feedback.',
    listening:'True when selections count toward the active pattern.',
    markers:'Marker transforms supplied by the scene builder.',
    notes:'XRI interactables in flower order.',
    notesPlayed:'Player selections counted during the round.',
    pattern:'Ordered zero-based flower indices that the player must repeat.',
    place:'XRI control that places the stage or brings it back.',
    placeText:'Caption showing the current placement action.',
    points:'Demonstration progress or number of correct selections.',
    prompt:'Prompt for the current demonstration, input or completion phase.',
    pulses:'Per-flower visual feedback levels.',
    right:'Text showing joint coverage and pinch strength for the right hand.',
    rightHand:'Right skeleton visual used for tracking feedback.',
    score:'Length of the current correct sequence. A mismatch returns it to zero.',
    sparks:'Per-flower burst graphics shown as pulses rise.',
    speaker:'Audio source that plays the assigned interaction effects.',
    stage:'Movable garden root, repositioned by surface placement.',
    step:'Index of the next flower in the demonstration.',
    tones:'Interaction sound effects assigned by flower index.',
    victory:'Completion sound effect for a correct sequence.'
});
describe('Tidepool',{
    bubbles:'Transforms of the drifting background bubbles.',
    click:'Control feedback sound effect.',
    clock:'Countdown label displayed on the game panel.',
    complete:'Sound effect for collecting all the pearls.',
    counter:'Pearl count label.',
    destination:'Current target in the 2D swimming plane.',
    elapse:'Elapsed animation time in seconds. Drives strokes and environmental movement.',
    ended:'The round is over. Use Home to reset the game.',
    find:'Sound effect for collecting a pearl.',
    fish:'Rigidbody2D that moves toward the destination and interacts with the playfield.',
    hearts:'Indicators for the remaining lives.',
    hint:'Current instruction or end-of-round message.',
    jellies:'Jellyfish colliders that can cost a life on contact.',
    lives:'Remaining hits the fish can take.',
    marker:'Sprite that indicates the swimming destination.',
    pauseButton:'XRI control for pausing or resuming play.',
    pauseLabel:'Caption showing the next pause or resume action.',
    paused:'True while gameplay is suspended.',
    pearls:'Collectible colliders in the game plane.',
    portrait:'Fish SpriteRenderer. Its frame, facing and tint respond to motion and temporary immunity.',
    resetButton:'XRI control for returning to the starting state.',
    score:'Number of pearls collected in the active round.',
    seconds:'Remaining time before the round ends.',
    sparkles:'Transforms used to animate a burst around a pickup.',
    speaker:'Audio source for pickup, hazard and button effects.',
    speed:'Swimming speed setting in scene units per second.',
    started:'A swimming command has started the timed round.',
    sting:'Sound effect when a jellyfish damages the fish.',
    strokes:'Sprite sequence displayed at eight stroke frames per second.'
});

describe('Glasswing',{
    view:'Main orthographic camera. ScreenToWorldPoint uses this projection to place the lights in the XY plane.',
    butterfly:'Shared transform at the midpoint between the two lights. The angle follows the line between the wings.',
    body:'Center artwork. Its scale pulses with the wing beat.',
    restart:'Background of Reset or Again. Hover and press scale this transform without changing the touch area.',
    wings:'Mint and coral wing sprites. Each one scales with the current span.',
    tips:'Draggable light markers in left, right order. Follow the contact ID through release.',
    flowers:'Targets for the current pair. A nearby light makes its flower grow.',
    pollen:'Burst sprites reused during the short transition between pairs.',
    guides:'Four directional dots per wing. The trail disappears close to a target.',
    stars:'Background highlights with staggered pulse timing.',
    rings:'Active halos when the corresponding light is close to its flower.',
    lit:'One score marker for each completed pair. NewFlight clears the whole row.',
    instruction:'Caption telling the player which light to move next.',
    resetLabel:'Button caption. Completing the flight changes Reset to Again.',
    leftTargets:'Sequence of mint flower positions in local scene units. Keep the list the same length as rightTargets and lit.',
    rightTargets:'Sequence of coral flower positions. Use positive X coordinates within the right wing’s reach.',
    radius:'Distance in scene units for matching a flower. Releasing inside 1.25 times this radius also snaps to the center.',
    settleSeconds:'Unscaled time for which both lights must stay in range before the pair counts.'
});

describe('GlowStop',{
    OnPointerEnter:'Ask the pond to preview the route to this index. The button accepts ray, fingertip and screen input.',
    OnPointerExit:'Discard the preview if this stop still owns it. A different hand may already have moved the preview.',
    Visit:'Send the button click to Glowbrook.Travel. OnEnable attaches the listener and OnDisable removes it.',
    index:'Zero is Home. One through three select the matching light and landing.',
    key:'The world-space uGUI Button. Its top raycast padding extends over the floating light.',
    pond:'The active Glowbrook component for this board.'
});
describe('Glowbrook',{
    Leave:'Clear a route preview only if the supplied index still owns it.',
    Preview:'Calculate the route to a stop without moving. The line appears for a complete path. A partial path shows a hint.',
    Restart:'Release the current path, warp to Home and restore both links, the three fireflies and counters.',
    SwitchBridges:'Change which link is active. Calls during travel or after a win are ignored.',
    Travel:'Request a stop from zero through three. Only a complete path accepted by the agent starts a move.',
    at:'Index of the last landing reached by the agent.',
    blocked:'Number of rejected moves in this round. Hover previews do not count.',
    board:'World pose used for both the baked data and the local endpoints of each crossing.',
    body:'Visual child of the agent. Its bounce and squash leave the navigation position unchanged.',
    bridges:'The two drawbridge pivots in west, east order. The links provide travel independently of the visual meshes.',
    destination:'Target stop index of the last accepted journey.',
    east:'True opens the right crossing. False opens the left.',
    floor:'NavMeshData built in the local coordinates of the pond. Registration follows the component lifetime.',
    frog:'The agent that owns the path. The sample sets its speed and acceleration in Unity units.',
    gathered:'Distinct fireflies collected. Returning Home with three completes the round.',
    insects:'Animated lights above stops one through three. Their active states record which ones remain.',
    keys:'World-space GlowStop controls in the same order as stops.',
    moves:'Number of accepted journeys, including revisits. A five-move solution visits the middle lily twice.',
    preview:'Stop with the current preview, or −1 if no stop owns the line.',
    prompt:'Text that explains the current goal or why a crossing is blocked.',
    reset:'Button that restarts the round, including during link traversal.',
    resetLabel:'Reset becomes Again after the winning return.',
    score:'Text showing the number of fireflies collected out of three.',
    stops:'Four landing transforms in index order. Keep them on the baked floor when moving the artwork.',
    swap:'Button to open one bridge and close the other. It is disabled during travel.',
    trail:'World-space LineRenderer for the corners of the accepted or previewed path.',
    travelling:'True from path acceptance until arrival or a sustained loss of the path.',
    won:'True after collecting all three lights and returning to Home.'
});
describe('PocketRail',{
    sunLine:'Upper route. The clip moves the Animator along X and Y and tilts the cab around Z.',
    moonLine:'Lower route. Keep X aligned with the Sun clip at every normalized time.',
    train:'Generic Animator driven by the output of the manual PlayableGraph.',
    wheels:'Three transforms that spin according to distance along the line.',
    cargo:'Parcel art in stop order. Each item hides on delivery and returns on reset.',
    bursts:'One animated starburst per parcel. These are reused across rounds.',
    lantern:'Engine artwork under the Animator. Its scale hides the join between loops.',
    sun:'World-space Button that calls TakeSun on click.',
    moon:'World-space Button that calls TakeMoon on click.',
    reset:'World-space Button that calls Restart on click.',
    sunLight:'Gold route indicator under the Sun button.',
    moonLight:'Blue route indicator under the Moon button.',
    score:'Text showing the delivered count and the total number of parcels.',
    prompt:'Text that changes at the start, on a missed loop and on completion.',
    resetLabel:'Reset changes to Again when the fifth parcel is delivered.',
    upper:'Route for each parcel. True selects Sun and false selects Moon.',
    stops:'Normalized parcel positions along the line. Align these entries with cargo, bursts and upper.',
    seconds:'Seconds per trip. The script uses a minimum of three seconds.',
    delivered:'Parcel count for the current round. Persists through a missed loop.',
    loops:'Completed passes through the right tunnel since the last reset.',
    progress:'Normalized time shared by both route clips.',
    blend:'Sun input weight from zero to one. Moon receives the remainder.',
    running:'True while the engine is moving.',
    high:'Sun is the selected destination when this is true. The actual blend changes over time.',
    won:'True from the last successful pickup until Restart.'
});
describe('FerryDesk',{
    Score:'Successful bookings in the current shift, from zero to three.',
    Complete:'True once all three passengers have a pass. A new shift clears this flag.',
    Daylight:'Style sheet attached by the Day button. Assign it before enabling the component.',
    Restart:'Clear the ticket, selection and score and return to the first sailing. The active theme stays in place.',
    Restarts:'Number of resets and new shifts requested since creation.'
});
describe('SkyDial',{
    Left:'West control. Its needle and target use a clockwise angle measured from the right.',
    Right:'East control. It has a separate capture owner so both hands can drag together.',
    Score:'Number of completed links from zero to three. Read this after the hold interval.',
    Restart:'Release both pointers, reset the score and return to the first pair of targets.',
    Restarts:'Number of restart requests since the component was created.',
    settleSeconds:'Unscaled seconds both needles must remain in their target arcs to count one link.'
});
describe('Dial',{
    Dial:'Use a distinct element name, a horizontal origin in panel pixels and an accent color.',
    Tune:'Cancel the current capture and set the start and goal angles in degrees.',
    Animate:'Advance the hover and press highlight by the specified number of seconds.',
    aligned:'True inside the target arc, within 16 degrees of the center in either direction.',
    angle:'Current clockwise angle of the needle in degrees.',
    canceled:'Number of pointer cancellations while this dial owned a drag.',
    captures:'Number of accepted pointer presses since creation.',
    goal:'Center of the target arc in degrees.',
    locked:'Stops dragging after the player completes the last pair.',
    owner:'UI Toolkit pointer ID for the active drag, or -1 when released.'
});
describe('Flight',{
    links:'Score as a float for the ProgressBar.value binding.',
    status:'Current instruction displayed in the hint label.'
});

describe('FieldSubject',{
    journal:'Game receiving focus or preview requests.',
    key:'The button that owns click, ray and poke feedback.',
    frame:'Bracket position relative to the center of the live monitor.',
    index:'Index of the bird and its matching print slot, starting at zero.',
    Choose:'Select this bird and start the zoom.',
    OnPointerEnter:'Preview the subject name while aiming.',
    OnPointerExit:'Restore the hint if this subject still owns the preview.'
});
describe('FieldNotes',{
    viewfinder:'Orthographic game camera on the dedicated scenery layer.',
    monitor:'The RawImage bound to the live 640 by 360 texture.',
    prints:'One RawImage per subject, enabled only after that photo is taken.',
    birds:'Animated subjects in album order. The parent transform marks a fixed camera center.',
    subjects:'Hover and selection components for the three focus brackets.',
    reticle:'Focus corners visible in the close view.',
    shutter:'Button enabled after the close view has had time to render.',
    wide:'Return to the wide view without saving a portrait.',
    reset:'Clear all three slots and return to the initial view.',
    prompt:'Current instruction or previewed bird name.',
    score:'Number of completed portraits out of three.',
    resetLabel:'Changes to Again on completion.',
    flash:'Fades over the viewfinder after each capture.',
    focus:'Current subject index or −1 for the wide view.',
    hover:'Previewed subject index or −1 when no bracket has focus.',
    count:'Number of populated album slots.',
    ready:'True when the shutter can capture a settled view.',
    complete:'True after the third unique portrait until Restart.',
    Restart:'Release print textures, reset the score and show all subjects.',
    Preview:'Show the name of an uncaptured bird in the wide view.',
    Leave:'Clear the given preview if it is still current.',
    Focus:'Start easing toward an uncaptured subject by zero-based index.',
    ZoomOut:'Cancel focus and ease back to the wide view.',
    Shoot:'Copy a completed viewfinder frame into the selected slot, then zoom out.'
});

describe('Sampling',{
    Cover:'Fill the screen. Crop the longer dimension while keeping the image proportions.',
    MatchHeight:'Keep the full height and center the horizontal crop.',
    MatchWidth:'Keep the full width and center the vertical crop.',
    Stretch:'Show the entire source. Different source and destination aspects can distort the result.'
});

describe('Updraft',{
    Ready:'True when both instruments match their targets, all hands can let go and a flight can start.',
    heading:'The left instrument converts the angle of an interactor attachment into a Wind notch.',
    lift:'The center instrument converts travel along the local X axis into a Lift stop.',
    launch:'The Fly switch rejects selection until Ready is true.',
    balloon:'Root of the envelope and basket. The flight animates its position and scale.',
    envelope:'The upper part of the balloon. Inspect the two mesh levels on its LODGroup.',
    basket:'The gondola lags the sway of the envelope by a small angle.',
    windSock:'Points toward the dial setting and flutters during idle and flight.',
    clouds:'Two silhouettes that bob at different points in the cycle.',
    ports:'Dock positions in route order. Each flight ends above the corresponding transform.',
    lights:'A lamp on each dock. It switches on during the last tenth of the flight.',
    progress:'Three lights beside the route number. A filled light represents a completed delivery.',
    readyKey:'Mint face of the launch button. Hidden while flying and after the final delivery.',
    flare:'The burner illuminates on takeoff and switches off on landing.',
    message:'The short instruction between the valley and the instruments.',
    counter:'Current route, from 1 / 3 through 3 / 3. Use delivered to count completed trips.',
    action:'Label on the Fly switch. It changes to Away during a flight and Done at the last dock.',
    delivered:'Number of completed trips. Restart clears it to zero.',
    flying:'True through ascent, approach and preparation of the next balloon. Reset stays available.',
    complete:'True after the final delivery. The last balloon remains at its dock until Restart.'
});
describe('UpdraftControl',{
    kind:'Which instrument owns this collider and receives its XRI events.',
    station:'Station whose state gates selection and handles launch or reset on release.',
    moving:'Pivot of the dial needle, sliding knob or moving button cap.',
    goal:'Gold target mark. A gauge can place it independently of the handle.',
    halo:'Focus ring. It grows on hover, expands on press and eases away on exit.',
    matched:'Secondary mint mark. Active while the selected notch matches the target.',
    value:'Current notch from zero at the left to four at the right.',
    target:'Requested notch. Use SetGoal to update the mark at the same time.',
    travel:'Half the rail length in local Unity units. The knob moves between negative and positive travel.',
    hover:'Animated focus weight from zero to one. Uses unscaled delta time.',
    pressure:'Animated press weight from zero to one. Selection drives it toward one.'
});
describe('Instrument',{
    Heading:'Turn the Wind needle by moving the attachment around the dial center.',
    Lift:'Slide the Lift knob left or right along the rail.',
    Launch:'Begin a trip when a valid press ends normally.',
    Reset:'Clear the route and return to the pad, including in midair.'
});

describe('Breakwater',{
    shore:'The visible Terrain. Its per-session data is shared with the collision surface.',
    seabed:'TerrainCollider on the shore object. Check it uses the same data after cloning.',
    ship:'Boat root. Moves along the local X axis and turns around at the next port.',
    lightHouse:'Rotating lantern at the top of the striped tower.',
    foam:'Stern wake. It appears while cargo is under way.',
    buoys:'Three markers positioned just above the higher of ground and sea.',
    smoke:'Steam puffs that move and scale on independent phases of the same clock.',
    raised:'Red markers for banks that leave less than 0.018 units of clearance.',
    lanes:'Mint rings that mark clear soundings while the boat is in port.',
    crates:'Cargo on the deck for the current trip.',
    markers:'One filled lamp for each completed crossing.',
    keys:'Three numbered keys, Hint, Sail and Reset in command order.',
    prompt:'The radio strip above the keys. It shows the next instruction or hint.',
    count:'The number of completed crossings out of three.',
    sail:'The action label changes from Sail to Again when the manifest is complete.',
    crossings:'Completed trips since Restart. Advances when the boat reaches port.',
    turns:'Numbered switches released since Restart. Six flips complete a perfect run.',
    selected:'Three low bits give the target heights, from the leftmost bank to the rightmost. One means raised.',
    hint:'Zero-based index of the suggested bank key, or minus one when there is no suggestion.',
    sailing:'True while a crossing is under way. Only Reset accepts a new selection then.',
    won:'True after the third crossing. Reset and Again both start a new game.',
    progress:'Fraction of the current crossing, from zero to one. Motion eases at both docks.',
    Sea:'Waterline at −0.12 Unity units in the authored world.',
    IsOpen:'True after the final height write when all soundings clear the keel and the boat can leave.'
});
describe('BreakwaterKey',{
    harbor:'Controller that decides which keys can be pressed and handles a normal release.',
    key:'Command index. The first three flip banks, followed by Hint, Sail and Reset.',
    cap:'Moving face of the button. The collider remains fixed while the face animates.',
    outline:'Gold ring on the bank. Preview uses the union of linked banks for both hands.',
    ring:'Edge cue on the button itself. It responds to hover, pressure and hints.',
    ready:'Bright face on the Sail key. It appears when a trip or a replay can begin.',
    focusBar:'Amber bar under a key. It stays on while at least one group has focus.',
    pressure:'Animated selection weight from zero to one. Drives cap travel toward the deck.',
    hover:'Animated hover or hint weight. Lighting eases away after exit.',
    gains:'Number of focus enters received, including additional groups on the same key.',
    losses:'Number of focus exits received. Another group may still own focus.',
    IsSelectableBy:'Applies the normal XRI filter and then checks whether this action is available during a crossing.',
    ProcessInteractable:'Updates pressure, hover, cap travel and the ring during the Dynamic phase.'
});


describe('Lightwell',{
    tiles:'One XRI switch per turnable cell, indexed from the lower left. The four fixed endpoints have no switch.',
    hint:'Mark the next correction, advance to the next puzzle or replay the game.',
    undo:'Reverse one quarter turn on the current board.',
    reset:'Restore the current board and empty its undo stack.',
    shapes:'Shared meshes for one end, a corner, a straight path and a junction.',
    wires:'Mesh filters on rotating children, one per cell.',
    filaments:'Path renderers that change material as light arrives.',
    stars:'Inner faces of the bottom, right and top stars, in that order.',
    marker:'Ring over the next tile suggested by Hint.',
    stageLabel:'Current puzzle number, counting from one.',
    progress:'Number of powered stars out of three.',
    prompt:'Turn count, hint instructions or completion message.',
    action:'Caption on the Hint, Next or Replay control.',
    cool:'Material for a disconnected wire or star center.',
    warm:'Material for a wire or star reached from the sun.',
    speaker:'Source shared by the turn and star effects.',
    tick:'Short sound for a turn that lights no new stars.',
    bloom:'Chord for an increase in the star count.',
    level:'Puzzle index from zero to two.',
    moves:'Turns still on the undo stack.',
    lamps:'Number of stars reachable from the sun.',
    marked:'Cell suggested by the current hint, or −1 without a hint.',
    Source:'Index of the fixed sun at the left edge of the middle row.',
    Size:'Width and height of the grid in cells.',
    Count:'Total number of grid cells, including empty ones.',
    Terminal:'True for the fixed sun or any of the three stars.'
});
describe('EchoKeys',{
    keys:'XRI targets for C, E, G and A, in order.',
    play:'Start a game, replay the phrase or play again after winning.',
    reset:'Return to free play and clear the score.',
    prompt:'Listening, answer and feedback text above the keyboard.',
    score:'Current round or completion label.',
    action:'Label on the play control.',
    voices:'One AudioSource per key with its own stereo pan.',
    bars:'Fourteen spectrum bars scaled by the measured signal.',
    faces:'Moving faces of the four keys, in note order.',
    steps:'Five indicators for progress through the phrase.',
    colors:'One material per note for correct answers.',
    dark:'Material for steps beyond the end of this phrase.',
    pending:'Material for steps waiting for an answer.',
    halos:'Four highlights that briefly follow the sounding keys.',
    round:'Zero during free play and one through three during a game.',
    length:'Number of notes in the current phrase.',
    cursor:'Number of correct answers in this attempt.',
    mistakes:'Wrong answers since the last reset.',
    replays:'Times the player asked to repeat a phrase.',
    played:'Notes triggered by the game or the player since reset.',
    ready:'True when all four clips have been written.',
    listening:'True while a phrase or a lead-in is playing. Key presses are ignored.',
    answering:'True while waiting for the player to repeat the notes.',
    complete:'True after the last correct note of the third round.',
    peak:'Largest sum of a pair of displayed frequency bins since reset.'
});

describe('WindChimes',{
    silk:'Unity Cloth component on the single-bone silk mesh. Five particles are pinned along the top edge.',
    tip:'Particle index at the center of the hem in Cloth.vertices. Locate it in the rest pose when you replace the mesh.',
    bead:'Visible clapper. Follows the particle with a small offset toward the viewer.',
    rings:'Three bell transforms in board space, ordered left, center and right.',
    lamps:'Rim renderers. The lit material marks the bell that will play next.',
    notes:'A separate arc for each note already played. Reset clears all three.',
    indicators:'The selected wind direction stays underlined after a hand moves away.',
    left:'Select by ray or poke to blow toward the left bell.',
    calm:'Select to turn off lateral acceleration. Gravity brings the ribbon back toward the center.',
    right:'Select by ray or poke to blow toward the right bell.',
    reset:'Select to clear the score and restore calm air.',
    caption:'A short instruction for the next note or the completed tune.',
    score:'Number of bells played out of three.',
    output:'AudioSource for the generated chimes.',
    tones:'Three locally generated sounds in playback order.',
    sleeping:'Material for a bell that cannot play yet.',
    lit:'Material for the active bell.',
    hit:'Material for a bell whose note has played.',
    count:'Number of completed notes in this tune.',
    direction:'Current wind setting. Negative blows left, positive blows right and zero is calm.',
    complete:'True once the three bells have rung in order.',
    contact:'Consecutive seconds inside the active ring. A single long frame can contribute at most 50 ms.'
});

describe('StrideSync',{
    StartX:'Local X position of the starting line, in Unity units.',
    FinishX:'Local X position where the root crosses the finish.',
    Pace:'Distance covered in one second at unit Avatar and transform scale.',
    Window:'Largest winning arrival gap in seconds.',
    Press:'Launch Mint with 0, Amber with 1 or reset with 2. An active walker ignores a second press.',
    ResetRace:'Seek both Animators to the first frame, restore their start positions and clear the clock.',
    mint:'Shorter walker. StrideDriver applies its root step in OnAnimatorMove.',
    amber:'Longer walker. The Animator applies its own root motion.',
    mintMoving:'True after Mint launches. It stays set through the finish until reset.',
    amberMoving:'True after Amber launches. It stays set through the finish until reset.',
    mintTime:'Elapsed seconds at Mint’s crossing, or −1 while waiting.',
    amberTime:'Elapsed seconds at Amber’s crossing, or −1 while waiting.',
    clock:'TextMesh for the start cue and final gap in milliseconds.',
    instructions:'Prompt for the next release or a correction after the finish.',
    complete:'True after both walkers have crossed the line.',
    elapsed:'Seconds since the first launch. The clock stops when both walkers finish.',
    finish:'Trophy shown for a win.',
    gap:'Absolute difference between the two interpolated arrival times in seconds. Read after complete.',
    indicator:'Needle that advances as Mint builds a lead.',
    keys:'Mint, Amber and Reset in lane order.',
    lead:'Head start in seconds calculated from the two Avatar scales, scene scales and course length.',
    window:'Active while releasing Amber should bring both walkers home together.',
    won:'True if the two crossing times are within Window.'
});
describe('StrideDriver',{
    distance:'Sum of root step lengths since this driver started, including prior races.',
    frames:'Number of OnAnimatorMove callbacks since the driver started.',
    motor:'Animator whose world displacement and rotation step the driver applies.'
});
describe('StrideKey',{
    ProcessInteractable:'Update the release cue, cap offset and pressure animation in the Dynamic phase.',
    cap:'The moving key surface.',
    depth:'Normalized press feedback from 0 at rest to 1 while selected.',
    lane:'0 for Mint, 1 for Amber and 2 for Reset.',
    lift:'Normalized hover or launch cue. A cue can raise a key before a hand arrives.',
    race:'Recipient for a completed release. Tracking loss cancels the action.',
    ring:'Highlight that pulses when a release is due.'
});
