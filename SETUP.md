# Party Queue: setup guide (about 15 minutes, free)

You need a Google account and the GitHub repository you already use for the app.
Firebase's screens change from time to time. If a button has moved, look for the same words nearby.

## 1. Create a Firebase project
1. Go to **console.firebase.google.com** and sign in.
2. Click **Create a project** (or **Add project**), name it `party-queue`, and click through.
   You can turn **Google Analytics** off, because the app doesn't use it.
3. Stay on the free **Spark** plan. Don't add a card or upgrade to Blaze.

## 2. Create the database
1. In the left menu, open **Build → Realtime Database** and click **Create Database**.
2. Pick the location closest to you.
3. Choose **Start in locked mode**. You'll add the real rules in step 5.

## 3. Turn on sign-in
1. Open **Build → Authentication** and click **Get started**.
2. On the **Sign-in method** tab, enable **Anonymous**. Players sign in this way automatically and never see it.
3. On the same tab, enable **Email/Password**. Leave "Email link" off.
   Hosts you invite create their own accounts with this. Anyone could make an account, but an account
   can't do anything without an invite code from you.
4. On the **Users** tab, click **Add user** and enter your email and a password. This is your admin login.
5. In the users list, copy your **User UID**, the long code next to your email. You need it in step 6.

## 4. Connect the app to your project
1. Click the gear icon, then **Project settings**.
2. Under **Your apps**, click the web icon `</>`, name it `Party Queue` and click **Register app**.
   Don't tick "Firebase Hosting".
3. Firebase shows a block of settings that starts with `const firebaseConfig = {`.
4. Open **config.js** in a text editor. Replace the example values between `{` and `}` with yours,
   and save.
5. Check that your settings include a `databaseURL` line. If they don't, copy the address shown at the top of the
   **Realtime Database** page (it ends in `firebaseio.com` or `firebasedatabase.app`) and add it:
   `databaseURL: "https://….firebaseio.com",`

## 5. Add the security rules
1. Open **Realtime Database → Rules**.
2. Delete everything in the box, then paste in the whole contents of **database.rules.json**.
3. Click **Publish**.

## 6. Make yourself the admin
1. Open **Realtime Database → Data**.
2. Hover over the top line (your database's name) and click **+**.
3. For **Key**, type `admins`. Click **+** next to it to add a child item, then
   enter **Key**: your User UID from step 3, **Value**: `true`. Click **Add**.

It should look like this:
```
admins
  └─ AbC123yourUserUid: true
```

This is the only time you need the Firebase console for people. Everyone else who should be able to
create rooms is invited from inside the app (see "Hosts" below).
If you sign in to the app before doing this step, it shows your account's ID under
"Setting up the admin account?" so you can copy it.

## 7. Upload to GitHub Pages
The easiest way is to push with git (or GitHub Desktop), which keeps the folders intact.

If you upload in the browser instead:
1. Click **Add file → Upload files** and drag in every file **and the `js` and `css` folders** from this project.
   GitHub keeps the folder structure when you drag folders in. The app won't start without them.
   `database.rules.json`, `SETUP.md` and the `tests` folder are optional. Uploading them does no harm.
2. Click **Commit changes** and wait a minute or two.

## 8. Optional: lock your key to your website
Your Firebase settings are visible in the app, as they are in every Firebase web app. The security rules
protect your data. To also stop the settings working from any other website:
1. Go to **console.cloud.google.com**, pick your project, and open **APIs & Services → Credentials**.
2. Open the key named **Browser key (auto created by Firebase)**.
3. Under **Application restrictions**, choose **Websites** and add `https://YOUR-USERNAME.github.io/*`.
4. Save. If you also open the app from somewhere else, such as a laptop file, add that address too.

## Hosts: letting other people create rooms
- **You (admin):** on the home screen, tap **👑 Manage hosts**, type who it's for, then tap **Create code** and **Send invite**.
  The message explains what to do. Each code works **once** and expires after **7 days**.
- **The new host:** opens the app, taps **Create a room (host)**, then **New here? Create an account**,
  signs up with their email and a password, and enters the code. From then on they can create rooms.
- **Hosts can't invite anyone.** Only you can, and the database rules enforce it.
- **To take someone's access away,** tap **Remove** next to them in Manage hosts. Rooms they're already
  running keep working, but they can't create new ones.
- Forgotten passwords: **Forgot password** on the sign-in screen emails a reset link.

## Using it
### Rooms
- **Admin or host:** tap **Create a room (host)**, give the room a name (e.g. "Curse of Strahd"), then your character.
  Everyone joins the waiting room with the 6-digit code. Tap **Make DM** on whoever runs the game, then **Start game**.
- **My rooms:** the home screen lists every room you've joined, with your character in each. Tap one to go back in.
- **Exit** takes you back to My rooms and keeps your character. **Leave this campaign** removes you and your
  character from that room for good.
- **Rooms never expire.** A room stays until its creator taps **Delete room**. The creator can also **Rename room**.
- Your rooms and characters belong to **this phone's browser**. Clearing the browser's data or switching phones
  starts you fresh; the DM can give you your old spot back (lock the room, then "Is <name>").

### Characters
- **🧘 Minimal view** (bottom of the screen, for you only): keeps the essentials and tucks the rest behind
  **▾ More**. Players keep the turn order, their turn, HP and conditions (level, XP, AC, passives, trackers, the
  question queue, handouts and the log wait behind More; the ✋ button and banners stay). The DM keeps the turn
  list and controls, the players and the question queue; adding enemies and the tools open from **＋ Add
  enemies & tools**. **Full view** brings everything back. Each phone remembers its own choice.
- **💾 Backup** (home screen): your characters, your monsters and saved encounters are kept on this phone only.
  **Save a backup file** now and then (it downloads a small file), and **Restore from a file** on a new phone or
  after clearing the browser. Restoring adds what the phone doesn't have and never changes or deletes anything.
- **🧙 My characters** (home screen): make characters before you join, with their game, level and the numbers
  from your character sheet (HP, AC, initiative bonus, D&D passives; each says where it is on D&D Beyond).
  They're kept on this phone. The list shows each one's game, level and which room it's in.
- **Joining:** after you type the room code you can play one of your characters for that room's game, make a new
  one, or just give a name and picture (handy for the DM). A character can be in one room at a time: choosing one
  that's in another room offers a **duplicate**, a separate copy with its own level and HP.
- **In the game, changes are saved back** to the character (HP, level, AC…). Leaving a campaign, being removed or
  the room being deleted frees the character to join another game.
- **My character** shows HP (optional), temp HP, level, conditions, death saves, concentration and your reaction.
- **✎ Edit** changes your character's name or picture. **🔄 Change** (or **Choose another character** when
  yours dies) makes a new character or brings in one of your others; the old one stays in your list.
- **Init bonus** + **🎲 Roll for me** rolls initiative for you. The bonus is remembered per campaign.
- **AC** (Daggerheart: **Evasion**): set it in My character. Everyone at the table sees it as 🛡 beside your
  initiative. The DM can change it too (a Shield spell, new armour).
- **Passive scores** (D&D): your passive Perception, Insight and Investigation. Only you and the DM can see them.
- **🏆 XP** (D&D, Pathfinder): from the first XP the DM gives you, My character shows your total and how much
  the next level needs. When you have enough, **⭐ Level up** (it never happens by itself). Pathfinder spends
  1,000 XP a level; D&D keeps counting. Tap the number to correct it. Saved with your character.
- **🎒 Trackers** (bottom of My character): spell slots and anything you count. **＋ Add** has ready-made ones for
  your game (D&D: spell slots, Heroic Inspiration, Hit Dice, Rage, Focus Points, Channel Divinity, Bardic
  Inspiration, Wild Shape; Pathfinder: spell slots by rank, Focus Points), or name your own and say when it comes
  back: after a long rest, after any rest, one after a short rest, or by hand. Tap a pip to use it, tap an empty one
  to get it back (more than 10: − and +). Only you and the DM see them, and they're saved with your character.
- **📜 Handouts:** when the DM shares one with you, a banner says so; **Open** shows it (tap a picture to see it
  bigger). Your handouts stay in the **Handouts** card to open again.
- **A rest:** when the DM rests the party, a card asks for your part: D&D short rest, the HP your Hit Dice gave
  back; Pathfinder night's rest, your HP back; Daggerheart, your two downtime moves (the app rolls them); Cosmere
  short rest, how your recovery die is split. **Done** or **Skip**.

### Players at the table
- **🎲 Dice** (the round button floating over the screen, for everyone; drag it out of the way): tap dice or type `2d6+3`, roll with advantage or disadvantage on a
  single d20, and choose **📢 To the table** (a line in the combat log) or **🤫 Just me**. Games with dice of their
  own have them too: Daggerheart's Duality dice (with Hope or Fear), Vampire dice pools with Hunger dice,
  Call of Cthulhu's d100 with bonus and penalty dice, Cyberpunk's d10 with criticals, Pathfinder against a DC.
  The DM's rolls are just for them unless they choose the table.
- **✋ I have a question** asks what kind: just raise your hand, quick question, rules question, or "I want to do something".
- **"You're up next"** appears (and the phone buzzes on Android) when you're on deck.

### The turn list
- **Now/Next bar:** while combat is on, a bar pinned under the top of the screen shows the round, who's acting
  now and who's next, for everyone. The DM's has a **Next turn** button too. Tap the bar to jump to the list.
- The list **rotates** so the current turn is always beside the buttons, with a **Round N** line where the
  next round starts. **⇅** chooses per phone: current turn at the **bottom** (the default, by your thumb, with
  the buttons below the list) or at the **top** (buttons above). The DM's buttons stay on screen as the list scrolls.
- Daggerheart has no rounds, so its list doesn't rotate; the bar shows who has the spotlight.

### DM tools
- **Next turn / Back**, **Start / End combat**, **Ask for rolls**, **↕ Reorder** for ties.
- **↶ Undo** at the top undoes your last action (next turn, adding or removing enemies, HP, conditions, end combat…).
- **Enemies:** name, picture, bonus, initiative (blank = roll each one), how many, HP (number or dice like 2d6+3),
  and **🫥 Hidden** to keep them secret until you reveal them. Enemy HP is only ever visible to the DM.
- **🏆 XP** (D&D, Pathfinder): when a fight ends, **Share XP** offers the defeated enemies' XP; tick who gets it
  and **Give** adds it to each player's total (or only post it to the log, if you level by milestones).
  **🏆 Give XP** under the players gives XP any time: a quest, a milestone, a fight the app didn't count, to
  each player or split between them. **Undo** takes it back.
- **📋 Encounters:** save the enemies you've added as an encounter (e.g. before the session) and add them again
  with one tap. Saved on the DM's device.
- **🎲 Make an encounter** (top of 📋 Encounters; D&D, Pathfinder, Daggerheart, Cosmere): pick a difficulty
  (the game's own: D&D 2024 Low / Moderate / High, plus Deadly for up to half again over High; D&D 2014 Easy to
  Deadly; Pathfinder Trivial to Extreme; Daggerheart Easier / Standard / Harder; Cosmere Easy to Above Hard) and a
  theme (a place such as Crypt, Forest or Sea, or a creature type such as Undead), and it builds a fight for the
  party from the monster list. The party is the players in the room at their level; change the number or level to
  plan for another group. Tap 🎲 on a line to swap that monster, **Make another** for a new one, then **Add to
  fight**, **🫥 Add hidden**, or **💾 Save** it with your encounters. Sea creatures only turn up at sea, and
  D&D uses the rule set chosen in the monster list.
- **📖 Stat blocks:** for a monster from the list, the DM sees its stat block: in its HP sheet (📖 Stat block), from
  ⓘ in the monster lookup (then **Use this monster**), and under a line of **Make an encounter** (tap its name).
  A combat card first (defences, HP, speed, attacks, its traits by name), **Show all** for the rest. Tap an attack
  or damage to roll it: only you see it.
- **💥 Damage several:** for a fireball or a breath weapon. Type the damage once (or dice like `8d6`, rolled once),
  pick its type, tick who's hit (**All enemies**, **All players**). Tap a target to switch Full, Half or None
  (Pathfinder: Double too). In D&D and Pathfinder pick the save and type the DC, then **🎲 Roll saves** rolls each
  enemy's from its stat block; set players' yourself. Resistances, Daggerheart thresholds and concentration
  checks work as in the HP sheet. **Undo** takes the whole thing back, and the log gets one line (hidden enemies
  aren't in it).
- **😮 Surprise** (D&D, before combat): tick who's surprised, players and enemies. With the 2014 rules they lose
  their first turn (Next skips them in round 1) and have no reaction until then. With the 2024 rules they roll
  initiative with disadvantage: players' **Roll for me** rolls twice and keeps the lower (anyone who had already
  rolled is asked again), and enemies roll again when you press Start combat and keep the lower. In a room with
  both rule sets you pick which rule each time.
- **📘 Rules** (D&D): which rules the room plays by, **2024**, **2014** or **2014 + 2024**. The room creator picks it
  with the game (the Game list has all three); the DM can change it later. It decides the monster list (one book,
  or both with the switch), how hard fights are rated and the encounter generator, surprise, the lair action
  button (2014 only) and the Exhaustion text. Rooms from before play both, as they did.
- **An enemy's turn:** its row in the turn list opens to show what it can do, from its stat block: its attacks
  and actions written out (to hit, damage) so you can roll your own dice, and small 🎲 buttons if you'd rather
  the app rolled (only you see the result). Reactions and legendary actions are listed by name, and **📖 Full
  stat block** has the rest. Enemies you typed in yourself (not from the monster list) don't have one.
- **⏱ Timer** (beside Ask for rolls): how long each turn has, from 30 seconds to 5 minutes, or off. Everyone sees
  the countdown on the current turn (and in the Now bar); at 0 it says **Time's up** and counts the time over, and
  that player's phone buzzes. It never skips anyone: you decide when to move on. **↻ Restart** gives the
  current turn a fresh clock.
- **📜 Handouts** (under the players): a letter, a map, a riddle. Give it a title, text and a picture if you like
  (shrunk to keep the free database small), then share it with **everyone**, **some players**, or **not yet** (prepare them before the session and share
  when the moment comes). Only the players you chose can open it. **✎** changes it or who has it, **🔔** shows it
  again, **✕** deletes it.
- **🌙 Rest** (Players card, out of combat; D&D, Pathfinder, Daggerheart, Cosmere): pick the short or long rest
  and who rests (everyone by default). The app does what the rules make automatic: D&D long rest full HP, temp HP
  gone, death saves reset, Exhaustion −1 (nobody at 0 HP rests); Pathfinder night's rest ends fatigued and lowers
  drained and doomed; Cosmere long rest brings back all health and focus, lowers Exhausted and heals flesh wounds;
  Daggerheart gives you Fear (1d4, or 1d4 + the number of players after a long rest). Trackers refill (D&D 2014:
  half the Hit Dice). Players finish their part on their phones. **Undo** takes it all back.
- **🏰 Add lair action:** adds a lair action at initiative 20 that loses ties.
- **Conditions** (tap ＋ Condition or ✎ Edit on any row): the 15 conditions, Exhaustion levels, concentration,
  reaction used, and for enemies **⚜ legendary actions** (tap the ⚜ badge to spend one; they refill on its turn).
  Give a condition a **⏱ timer** and it counts down and ends by itself.
- **Concentration:** when a concentrating creature takes damage, the app asks for a Constitution save
  (DC 10 or half the damage). Dropping to 0 HP ends it.
- **❤️ HP hidden / Party sees HP:** choose whether players can see each other's HP.
- **🛡 AC** (D&D, Pathfinder; Daggerheart: Difficulty): picking a monster from the list fills in its AC, or type it
  in the AC box. You always see it beside its initiative. Players see it once you show it: one enemy at a time
  (**👁 Show players** in its HP sheet), or every enemy at once with **🛡 Enemy AC**, which also covers enemies
  you add or reveal while it's on.
- **👁 Passive check** (D&D, at the top of the Initiative card, in or out of combat): pick Perception, Insight or Investigation and type the DC, and it lists who notices.
  Tap **±0** on a player for advantage (+5) or disadvantage (−5). It only happens on your phone: nothing is
  saved or logged, so nobody is tipped off.
- **📜 Combat log:** rounds, knock-outs, death saves, conditions and more. It never mentions hidden enemies
  or enemy HP.

### Game systems
When you create a room, pick the game under **Game** (for D&D, also which rules: 2024, 2014, or both). The room creator can change it in the waiting room before pressing Start. Each game gets its own turn order, conditions and rules for going down. In every game, conditions that aren't in the list can be added under **Other**.

| Game | Turn order | Going down |
|---|---|---|
| D&D 5e | d20 + bonus initiative | Death saves (as before) |
| Pathfinder 2e | d20 + bonus initiative. Knocked-out characters move to just before the attacker. | Dying and wounded values, recovery checks (flat DC 10 + dying), Doomed lowers the death point, Heroic Recovery with Hero Points. Frightened drops by 1 at the end of each turn. |
| Daggerheart | No initiative. Players take the spotlight (🙋 I'll act) and pass it to each other (🤝); while the GM has it, their buttons are greyed out. It goes to the GM for free when a player taps ❌ failed a roll or 😈 rolled with Fear (+1 Fear automatically), or the GM taps one of those or ✨ Opening. At any other time the GM can **⚡ Interrupt** by spending 1 Fear. For tables with new players, the GM can turn on **🧑‍🏫 I pass the spotlight** to hand it out with 🔦 on each player's row. On the GM's turn, tap ⚔️ on an adversary (greyed out while the players have the spotlight): the first move is free and each extra move costs 1 Fear. An adversary can't act twice in one GM turn unless you gave it **Relentless** when adding it. Then tap ↩ Back to the players. The optional spotlight tracker gives each player 3 tokens; once yours are used, you wait until everyone's are, then they refill. | HP, Stress and Armor slots with Major/Severe thresholds. Last HP marked: Blaze of Glory, Avoid Death (scar on a Hope die ≤ level) or Risk It All (Hope vs Fear die). Full Stress makes you Vulnerable. For adversaries, type `thr 7 14` in their HP box, then damage marks 1, 2 or 3 HP. |
| Cosmere RPG | At the start of every round, everyone picks ⚡ fast or 🐢 slow, and the round can't start until every player has answered (the GM can pick for someone who isn't responding, and sets the enemies). Order: fast players, fast enemies, slow players, slow enemies. A 👑 boss gets both a fast and a slow turn. | 0 health: Unconscious, then injury rolls (d20 + deflect, −5 per injury). Tracks Focus and Investiture. |
| Call of Cthulhu 7e | Highest DEX first. 🔫 readied firearm adds 50. | Major wound (half max HP in one blow), dying at 0 HP with a major wound (CON roll each round), killed outright by max HP in one blow. Tracks Sanity (with the INT-roll reminder for 5+ lost), Luck and Magic points. Says Keeper instead of DM. |
| Vampire: The Masquerade 5e | Each round, everyone declares close combat, ranged, starting a fight or something else, in that order. Optional Dex + Wits for ties. | Health and Willpower trackers with superficial (halved) and aggravated damage, Impaired when full, torpor (or death for mortals). Hunger and Humanity. Type `s6` in an NPC's HP box for halved superficial damage. Says Storyteller. |
| Cyberpunk RED | d10 + REF initiative | Seriously wounded below half HP, mortally wounded at 0, death saves under BODY with a rising penalty (a 10 always fails), stabilise to 1 HP. Critical injuries are in the condition list. |

Concentration, legendary actions and lair actions only appear in D&D.

## If something goes wrong
- **"This copy of the app isn't connected to a Firebase project yet"**: config.js still has the example
  values, or it wasn't uploaded.
- **"Not allowed (permission denied)"**: the rules from step 5 weren't published, or for owners,
  your UID isn't under `admins` (step 6).
- **"This sign-in method isn't turned on"**: enable Anonymous and Email/Password (step 3).
- **"Wrong email or password"**: check the user you added in step 3.
