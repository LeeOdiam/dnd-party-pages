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
1. In your repository, **delete** the old `peerjs.min.js`. It isn't used any more.
2. Click **Add file → Upload files** and drag in every file from this folder.
   `database.rules.json` and `SETUP.md` are optional. Uploading them does no harm.
3. Click **Commit changes** and wait a minute or two.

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
- **Admin or host:** tap **Create a room (host)** and sign in once. Everyone joins the waiting room with the code.
  Tap **Make DM** on whoever is running the game, then **Start game**.
- **Players:** tap **Join a game**, enter the code, a name and a picture.
- **Switching the DM:** the owner can change the DM at any time from the **Room owner** card, or go back
  to the waiting room.
- **Lock:** the DM or owner can lock the room. People who are already in can still rejoin after a crash.
  New devices have to be approved, and the DM can give someone their old spot if they're on a new phone.
- **Old rooms** are deleted automatically 2 days after you create a new one.

## If something goes wrong
- **"This copy of the app isn't connected to a Firebase project yet"**: config.js still has the example
  values, or it wasn't uploaded.
- **"Not allowed (permission denied)"**: the rules from step 5 weren't published, or for owners,
  your UID isn't under `admins` (step 6).
- **"This sign-in method isn't turned on"**: enable Anonymous and Email/Password (step 3).
- **"Wrong email or password"**: check the user you added in step 3.
