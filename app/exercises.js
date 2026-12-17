// Exercise library. Each entry:
// [id, name, group, main muscle region, watch mode (null = log by hand), equipment, trains the stretch?, helper regions, how-to]
// Watch modes: CURL, EXTEND, RAISE, ROW, PRESS. Only some are tested on the device (see notes).
const EXERCISE_ROWS = [
  // ---- CHEST ----
  ["flat-db-press","Flat DB Press","chest","Mid chest","PRESS","db",true,["Front delts","Triceps lateral head"],"Lie flat, DBs over your chest. Lower to a deep stretch with elbows ~45°, press up and slightly in."],
  ["incline-db-press","Incline DB Press","chest","Upper chest","PRESS","db",true,["Front delts","Triceps lateral head"],"Bench at 30–45°. Lower the DBs to the sides of your upper chest, press back up over your collarbones."],
  ["decline-db-press","Decline DB Press","chest","Lower chest","PRESS","db",true,["Triceps lateral head"],"Slight decline. Lower to the bottom of your chest, press up."],
  ["bench-press","Barbell Bench Press","chest","Mid chest","PRESS","barbell",false,["Front delts","Triceps lateral head"],"Shoulder blades back and down, bar to mid chest, drive up. Use a spotter or safeties to failure."],
  ["incline-bench","Incline Barbell Press","chest","Upper chest","PRESS","barbell",false,["Front delts","Triceps lateral head"],"Bench at 30°. Bar touches upper chest, press up over your face."],
  ["machine-chest-press","Machine Chest Press","chest","Mid chest","PRESS","machine",false,["Front delts","Triceps lateral head"],"Handles at mid chest. Press out, control the way back to a full stretch."],
  ["incline-machine-press","Incline Machine Press","chest","Upper chest","PRESS","machine",false,["Front delts"],"Seat so handles start at upper chest. Press and return slowly."],
  ["smith-incline","Smith Incline Press","chest","Upper chest","PRESS","machine",false,["Front delts","Triceps lateral head"],"Bench at 30° under the Smith bar. Lower to upper chest, press."],
  ["cable-fly","Cable Fly (mid)","chest","Mid chest",null,"cable",true,["Front delts"],"Pulleys at shoulder height. Slight elbow bend, open wide to a stretch, hug together."],
  ["low-cable-fly","Low-to-High Cable Fly","chest","Upper chest",null,"cable",true,["Front delts"],"Pulleys low. Sweep up and in to eye level."],
  ["high-cable-fly","High-to-Low Cable Fly","chest","Lower chest",null,"cable",true,[],"Pulleys high. Sweep down and in to your hips."],
  ["db-fly","DB Fly","chest","Mid chest",null,"db",true,["Front delts"],"Flat bench, slight elbow bend, open to a deep stretch, squeeze up."],
  ["pec-deck","Pec Deck","chest","Mid chest",null,"machine",true,[],"Elbows slightly bent, open to a stretch, bring handles together."],
  ["dips","Chest Dips","chest","Lower chest",null,"bodyweight",true,["Triceps lateral head","Front delts"],"Lean forward, lower until shoulders are below elbows, push up."],
  ["push-up","Push-Up","chest","Mid chest",null,"bodyweight",false,["Triceps lateral head","Front delts"],"Body straight, chest to the floor, push up."],
  // ---- BACK ----
  ["lat-pulldown","Lat Pulldown","back","Lats","ROW","cable",true,["Biceps short head"],"Full stretch at the top, pull elbows down to your sides."],
  ["close-pulldown","Close-Grip Pulldown","back","Lats","ROW","cable",true,["Biceps short head"],"Neutral close grip, pull to upper chest, stretch at top."],
  ["single-arm-pulldown","Single-Arm Cable Pulldown","back","Lats","ROW","cable",true,[],"Kneel or sit, pull elbow down to your hip, let the lat stretch fully."],
  ["pull-up","Pull-Up","back","Lats",null,"bodyweight",true,["Biceps short head"],"Dead hang to chin over bar. Add weight when easy."],
  ["chin-up","Chin-Up","back","Lats",null,"bodyweight",true,["Biceps short head"],"Palms facing you. Dead hang to chin over bar."],
  ["bb-row","Barbell Row","back","Upper back","ROW","barbell",false,["Lats","Rear delts","Biceps short head"],"Hinge to ~45°, pull the bar to your lower ribs."],
  ["db-row","One-Arm DB Row","back","Lats","ROW","db",true,["Upper back","Rear delts"],"Hand on bench, let the DB hang to a stretch, pull to your hip."],
  ["chest-supported-row","Chest-Supported Row","back","Upper back","ROW","db",false,["Lats","Rear delts"],"Chest on an incline bench, row DBs to your ribs."],
  ["seated-cable-row","Seated Cable Row","back","Upper back","ROW","cable",true,["Lats","Biceps short head"],"Reach forward for a stretch, row to your stomach, chest up."],
  ["machine-row","Machine Row","back","Upper back","ROW","machine",false,["Lats","Rear delts"],"Chest on the pad, pull elbows back, squeeze."],
  ["t-bar-row","T-Bar Row","back","Upper back","ROW","machine",false,["Lats"],"Chest on pad or hinged, row to your chest."],
  ["pullover","Cable Pullover","back","Lats",null,"cable",true,[],"Arms nearly straight, sweep the bar from overhead down to your thighs."],
  ["shrug","DB Shrug","back","Traps",null,"db",false,[],"Shoulders straight up to your ears, pause, lower."],
  ["back-extension","Back Extension","back","Lower back",null,"bodyweight",false,["Glutes","Hamstrings"],"Hinge at the hips over the pad, rise to straight."],
  // ---- SHOULDERS ----
  ["db-shoulder-press","Seated DB Shoulder Press","shoulders","Front delts","PRESS","db",false,["Side delts","Triceps lateral head"],"Seated upright, DBs at ear level, press overhead. Tested on the watch."],
  ["machine-shoulder-press","Machine Shoulder Press","shoulders","Front delts","PRESS","machine",false,["Side delts","Triceps lateral head"],"Handles at shoulder height, press up, control down."],
  ["ohp","Standing Overhead Press","shoulders","Front delts","PRESS","barbell",false,["Side delts","Triceps lateral head"],"Squeeze glutes, press the bar overhead, head through at the top."],
  ["db-lateral-raise","DB Lateral Raise","shoulders","Side delts","RAISE","db",false,[],"Lead with elbows, raise to shoulder height, lower slowly. Tested on the watch."],
  ["cable-lateral-raise","Cable Lateral Raise","shoulders","Side delts","RAISE","cable",true,[],"Cable from low, behind your body. Raise out to shoulder height."],
  ["machine-lateral-raise","Machine Lateral Raise","shoulders","Side delts","RAISE","machine",false,[],"Pads on the outside of your arms, raise to shoulder height."],
  ["front-raise","DB Front Raise","shoulders","Front delts","RAISE","db",false,[],"Raise in front to eye level, lower slowly."],
  ["rear-delt-fly","Rear Delt DB Fly","shoulders","Rear delts","RAISE","db",false,["Upper back"],"Hinged over, raise DBs out wide, pinkies up."],
  ["reverse-pec-deck","Reverse Pec Deck","shoulders","Rear delts",null,"machine",false,["Upper back"],"Face the pad, sweep handles back wide."],
  ["face-pull","Face Pull","shoulders","Rear delts","ROW","cable",false,["Upper back"],"Rope at face height, pull to your forehead, elbows high."],
  ["upright-row","Cable Upright Row","shoulders","Side delts",null,"cable",false,["Traps"],"Pull to chest height leading with elbows."],
  // ---- BICEPS ----
  ["db-curl","DB Curl","biceps","Biceps short head","CURL","db",false,["Biceps long head"],"Elbows pinned at your sides, curl up, lower all the way. Tested on the watch."],
  ["hammer-curl","Hammer Curl","biceps","Brachialis","CURL","db",false,["Forearms"],"Palms facing each other, curl up, lower slowly. Tested on the watch."],
  ["incline-db-curl","Incline DB Curl","biceps","Biceps long head","CURL","db",true,["Biceps short head"],"Bench at 45–60°, arms hang behind you, curl without moving the elbows."],
  ["bayesian-curl","Bayesian Cable Curl","biceps","Biceps long head","CURL","cable",true,[],"Face away from a low cable, arm behind you, curl forward."],
  ["preacher-curl","Preacher Curl","biceps","Biceps short head","CURL","db",true,[],"Armpit on the pad, lower to almost straight, curl up."],
  ["machine-preacher","Machine Preacher Curl","biceps","Biceps short head","CURL","machine",true,[],"Line elbows up with the pivot, full stretch, curl."],
  ["ez-curl","EZ-Bar Curl","biceps","Biceps short head","CURL","barbell",false,["Biceps long head"],"Elbows at sides, curl the bar to your chest."],
  ["bb-curl","Barbell Curl","biceps","Biceps short head","CURL","barbell",false,["Biceps long head"],"Straight bar, elbows still, curl and lower slowly."],
  ["cable-curl","Cable Curl","biceps","Biceps short head","CURL","cable",false,["Biceps long head"],"Low cable, elbows pinned, curl up."],
  ["concentration-curl","Concentration Curl","biceps","Biceps short head","CURL","db",false,[],"Seated, elbow on inner thigh, curl up and squeeze."],
  ["spider-curl","Spider Curl","biceps","Biceps short head","CURL","db",false,[],"Chest on an incline bench, arms hang straight down, curl."],
  ["reverse-curl","Reverse Curl","biceps","Brachialis","CURL","barbell",false,["Forearms"],"Palms down, curl the bar up."],
  ["rope-hammer-curl","Cable Rope Hammer Curl","biceps","Brachialis","CURL","cable",false,["Forearms"],"Rope on a low cable, neutral grip, curl."],
  // ---- TRICEPS ----
  ["oh-db-extension","Overhead DB Extension","triceps","Triceps long head","EXTEND","db",true,["Triceps lateral head"],"One DB overhead with both hands, lower behind your head to a deep stretch, extend. Tested on the watch."],
  ["oh-cable-extension","Overhead Cable Extension","triceps","Triceps long head","EXTEND","cable",true,["Triceps lateral head"],"Face away from the cable, rope behind your head, extend forward and up."],
  ["single-oh-extension","Single-Arm Overhead DB Extension","triceps","Triceps long head","EXTEND","db",true,[],"One arm overhead, lower behind your head, extend. Wear the watch on the working arm."],
  ["skull-crusher","Skull Crusher","triceps","Triceps long head","EXTEND","barbell",true,["Triceps lateral head"],"Lie flat, lower the EZ bar behind your head, extend. Watch settings may need tuning."],
  ["rope-pushdown","Rope Pushdown","triceps","Triceps lateral head",null,"cable",false,["Triceps long head"],"Elbows pinned, push the rope down and spread at the bottom. Watch mode coming."],
  ["bar-pushdown","Straight-Bar Pushdown","triceps","Triceps lateral head",null,"cable",false,[],"Elbows pinned, push down to straight arms. Watch mode coming."],
  ["single-pushdown","Single-Arm Cable Pushdown","triceps","Triceps lateral head",null,"cable",false,[],"One arm, elbow pinned, extend down. Watch mode coming."],
  ["db-kickback","DB Kickback","triceps","Triceps lateral head",null,"db",false,[],"Hinged over, upper arm still, extend back."],
  ["close-grip-bench","Close-Grip Bench Press","triceps","Triceps lateral head","PRESS","barbell",false,["Mid chest"],"Hands shoulder-width, elbows tucked, press."],
  ["tricep-dips","Bench Dips","triceps","Triceps lateral head",null,"bodyweight",false,[],"Hands on a bench behind you, lower and press up."],
  // ---- FOREARMS / ABS ----
  ["wrist-curl","Wrist Curl","forearms","Forearms",null,"db",false,[],"Forearms on a bench, curl the weight with your wrists."],
  ["cable-crunch","Cable Crunch","core","Abs",null,"cable",true,[],"Kneel, rope by your head, crunch your ribs to your hips."],
  ["hanging-leg-raise","Hanging Leg Raise","core","Abs",null,"bodyweight",true,[],"Hang, raise knees or straight legs up, no swinging."],
  ["ab-wheel","Ab Wheel","core","Abs",null,"bodyweight",true,[],"Roll out as far as you can control, pull back with abs."],
  ["plank","Plank (seconds as reps)","core","Abs",null,"bodyweight",false,[],"Straight line, squeeze abs and glutes. Log seconds as reps."],
  // ---- LEGS (log by hand for now) ----
  ["back-squat","Barbell Back Squat","legs","Quads",null,"barbell",true,["Glutes"],"Brace, sit down between your heels, drive up."],
  ["hack-squat","Hack Squat","legs","Quads",null,"machine",true,["Glutes"],"Feet mid platform, go deep, push through mid-foot."],
  ["leg-press","Leg Press","legs","Quads",null,"machine",true,["Glutes"],"Lower until knees are deep, don't lock out hard."],
  ["leg-extension","Leg Extension","legs","Quads",null,"machine",false,[],"Pad on lower shins, extend, lower slowly."],
  ["bulgarian-split-squat","Bulgarian Split Squat","legs","Quads",null,"db",true,["Glutes"],"Back foot on bench, lower the back knee down, drive up."],
  ["walking-lunge","Walking Lunge","legs","Glutes",null,"db",true,["Quads"],"Long steps, back knee near the floor."],
  ["rdl","Romanian Deadlift","legs","Hamstrings",null,"barbell",true,["Glutes","Lower back"],"Soft knees, push hips back to a hamstring stretch, stand up."],
  ["deadlift","Deadlift","legs","Hamstrings",null,"barbell",false,["Glutes","Lower back","Upper back"],"Bar over mid-foot, brace, push the floor away."],
  ["seated-leg-curl","Seated Leg Curl","legs","Hamstrings",null,"machine",true,[],"Lean forward slightly for more stretch, curl down."],
  ["lying-leg-curl","Lying Leg Curl","legs","Hamstrings",null,"machine",false,[],"Hips down, curl heels to glutes."],
  ["hip-thrust","Hip Thrust","legs","Glutes",null,"barbell",false,["Hamstrings"],"Upper back on bench, drive hips up, chin tucked."],
  ["standing-calf-raise","Standing Calf Raise","legs","Calves",null,"machine",true,[],"Full stretch at the bottom, pause, rise up high."],
  ["seated-calf-raise","Seated Calf Raise","legs","Calves",null,"machine",true,[],"Knees bent, full stretch, rise up."],
  ["hip-adduction","Hip Adduction","legs","Adductors",null,"machine",true,[],"Squeeze legs together, open to a stretch."]
];

const EXERCISES = {};
EXERCISE_ROWS.forEach(([id, name, group, muscle, mode, equip, stretch, helpers, howto]) => {
  EXERCISES[id] = { id, name, group, muscle, mode, equip, stretch, helpers, howto };
});

const GROUP_NAMES = { chest:"Chest", back:"Back", shoulders:"Shoulders", biceps:"Biceps", triceps:"Triceps",
  forearms:"Forearms", core:"Abs", legs:"Legs" };

// Muscle regions the app tracks sets for (in display order)
const REGIONS = ["Upper chest","Mid chest","Lower chest","Lats","Upper back","Traps","Lower back","Front delts","Side delts",
  "Rear delts","Biceps long head","Biceps short head","Brachialis","Triceps long head","Triceps lateral head","Forearms",
  "Abs","Quads","Hamstrings","Glutes","Calves","Adductors"];

// Watch mode -> a default exercise (used to bring old v1 history over)
const MODE_DEFAULT_EX = { CURL:"db-curl", EXTEND:"oh-db-extension", RAISE:"db-lateral-raise", ROW:"db-row", PRESS:"db-shoulder-press" };

// Split presets. Each day: [name, [exercise ids]]; an empty list = rest day
const SPLIT_PRESETS = [
  { id:"daniel6", name:"Chest/Bi · Back/Tri · Shoulders/Legs · Upper · Lower", short:"Daniel's 6-day", days:[
    ["Chest / Biceps",["incline-db-press","flat-db-press","cable-fly","incline-db-curl","hammer-curl"]],
    ["Back / Triceps",["lat-pulldown","chest-supported-row","db-row","oh-cable-extension","rope-pushdown"]],
    ["Shoulders / Legs",["db-shoulder-press","db-lateral-raise","rear-delt-fly","hack-squat","rdl","seated-leg-curl"]],
    ["Rest",[]],
    ["Upper",["incline-db-press","lat-pulldown","machine-chest-press","seated-cable-row","cable-lateral-raise","bayesian-curl","oh-db-extension"]],
    ["Lower",["back-squat","rdl","leg-extension","seated-leg-curl","standing-calf-raise","cable-crunch"]] ]},
  { id:"ppl", name:"Push / Pull / Legs", short:"PPL", days:[
    ["Push",["incline-db-press","machine-chest-press","db-shoulder-press","db-lateral-raise","oh-cable-extension","rope-pushdown"]],
    ["Pull",["lat-pulldown","seated-cable-row","rear-delt-fly","incline-db-curl","hammer-curl"]],
    ["Legs",["back-squat","rdl","leg-extension","seated-leg-curl","standing-calf-raise"]],
    ["Push",["flat-db-press","incline-machine-press","machine-shoulder-press","cable-lateral-raise","skull-crusher","bar-pushdown"]],
    ["Pull",["pull-up","chest-supported-row","face-pull","bayesian-curl","preacher-curl"]],
    ["Legs",["hack-squat","hip-thrust","lying-leg-curl","walking-lunge","seated-calf-raise"]],
    ["Rest",[]] ]},
  { id:"ul", name:"Upper / Lower", short:"Upper/Lower", days:[
    ["Upper A",["incline-db-press","lat-pulldown","db-shoulder-press","seated-cable-row","incline-db-curl","oh-cable-extension"]],
    ["Lower A",["back-squat","rdl","leg-extension","standing-calf-raise"]],
    ["Rest",[]],
    ["Upper B",["flat-db-press","chest-supported-row","db-lateral-raise","pull-up","hammer-curl","rope-pushdown"]],
    ["Lower B",["hack-squat","seated-leg-curl","hip-thrust","seated-calf-raise"]],
    ["Rest",[]],["Rest",[]] ]},
  { id:"arnold", name:"Arnold Split", short:"Arnold", days:[
    ["Chest / Back",["incline-db-press","lat-pulldown","flat-db-press","seated-cable-row","db-fly"]],
    ["Shoulders / Arms",["db-shoulder-press","db-lateral-raise","ez-curl","skull-crusher","hammer-curl","rope-pushdown"]],
    ["Legs",["back-squat","rdl","leg-extension","seated-leg-curl","standing-calf-raise"]],
    ["Chest / Back",["bench-press","bb-row","cable-fly","pull-up"]],
    ["Shoulders / Arms",["machine-shoulder-press","cable-lateral-raise","incline-db-curl","oh-cable-extension"]],
    ["Legs",["hack-squat","hip-thrust","lying-leg-curl","seated-calf-raise"]],
    ["Rest",[]] ]},
  { id:"full", name:"Full Body (3 days)", short:"Full Body", days:[
    ["Full Body A",["back-squat","flat-db-press","lat-pulldown","db-lateral-raise","db-curl"]],
    ["Rest",[]],
    ["Full Body B",["rdl","incline-db-press","seated-cable-row","oh-cable-extension","hammer-curl"]],
    ["Rest",[]],
    ["Full Body C",["leg-press","machine-chest-press","chest-supported-row","cable-lateral-raise","bayesian-curl"]],
    ["Rest",[]],["Rest",[]] ]},
  { id:"bro", name:"Bro Split", short:"Bro Split", days:[
    ["Chest",["bench-press","incline-db-press","cable-fly","dips"]],
    ["Back",["pull-up","bb-row","lat-pulldown","seated-cable-row","shrug"]],
    ["Shoulders",["ohp","db-lateral-raise","cable-lateral-raise","rear-delt-fly"]],
    ["Legs",["back-squat","leg-press","rdl","leg-extension","seated-leg-curl","standing-calf-raise"]],
    ["Arms",["ez-curl","incline-db-curl","hammer-curl","skull-crusher","rope-pushdown","oh-cable-extension"]],
    ["Rest",[]],["Rest",[]] ]}
];
