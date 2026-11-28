# Doktor Sulph: GitHub Pages edition

A static site (no build step). Everyone can read it. Only you can change it.

## Put it online (5 minutes)

1. Create a repo on GitHub, e.g. `doktor-sulph` (or `<you>.github.io` for the root URL).
2. Upload everything in this folder to the repo's default branch (keep the `.nojekyll`, `content/` and `photos/` entries).
3. Repo **Settings > Pages**: Source = *Deploy from a branch*, branch = `main`, folder = `/ (root)`.
4. Open `https://<you>.github.io/<repo>/` after a minute.

## Create your admin token (once)

GitHub > **Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**

- Repository access: **Only select repositories** -> pick this repo only
- Permissions: **Contents: Read and write** (nothing else)
- Expiration: 90 days or less (you can make a new one any time)

Then open `https://<you>.github.io/<repo>/#admin`, enter `owner/repo`, paste the token and **choose an admin password** (10+ characters, a long passphrase is best).
The token is then stored on that device only, encrypted with your password. From then on you just type the password.
The admin page is not linked anywhere on the site; you reach it by adding `#admin` to the address.
On a new device, paste the token again (and set a password there too).

## Using it

- **Posts**: write in the editor (`# heading`, `**bold**`, `*italic*`, `` `code` ``, `[text](https://...)`, `- list`, `> quote`, fenced code). Publish / edit / delete.
- **Photos**: drag files in. They are resized to 2400 px and re-encoded as JPEG, which also removes camera and GPS metadata.
- Every change is a commit in your repo (so you can always undo it in GitHub), and goes live about a minute later when Pages redeploys.

## How protection works

| Thing | Who can do it | Enforced by |
|---|---|---|
| Read posts and photos | anyone | they are public files |
| Change posts, photos, code | only accounts with write access to the repo | **GitHub** (the admin page just calls GitHub's API with your token) |
| Use the admin page | anyone can open it, but nothing works without your password (on your device) or token | GitHub rejects every write |

- The token is never in the code or the repo. It stays in memory, and if you set a password it is also kept on that one device, encrypted with your password (PBKDF2, 600,000 rounds, AES-256-GCM). Nothing is stored in clear.
- Wrong password guesses are slowed down, and the admin locks itself after 15 minutes without a click or keypress. "forget this device" deletes the stored token.
- `index.html` has a Content-Security-Policy that only lets the page talk to itself and `api.github.com`, so even a script injected into the page could not send the token elsewhere.
- Everything people write is drawn as text. Links must be `https://`. Image paths must look like `photos/<id>.jpg`.
- Turn on **two-factor authentication** for your GitHub account; it is the real key to the site. Never share the token, and revoke it from GitHub settings if a device is lost.
- Don't add collaborators to the repo unless you want them to be able to change the site.

## Files

- `index.html`, `styles.css`, `script.js`: the landing scene
- `site.js`: Blogs, Photos and Admin pages
- `content/posts.json`, `content/photos.json`: your content (edited by the admin page)
- `photos/`: uploaded images
- `fonts/`: DT Nouveau, Aspekta, Picaflor (check each font's licence allows web use)
- If you use a custom domain, set `CONFIG.owner` and `CONFIG.repo` at the top of `site.js`.

## FAQ

**Do I need a database?** No. Your posts and photos are files in the repo, and Git is the database: every change is a commit you can inspect or undo. That is also your backup. You would only need a database (and a server) if you want things this setup cannot do: visitor accounts or comments, private posts, or thousands of entries edited by many people.

**Why isn't the password just checked by the page?** A GitHub Pages site is public files. A password check written in page JavaScript can be read and skipped by anyone, so it would only look like protection. Here the password only unlocks *your* token on *your* device, and GitHub is what actually refuses everyone else.

**I forgot the password.** Choose "forget this device", then paste the token again. If the token is lost too, create a new one in GitHub settings and revoke the old one.

**Is a weak password a problem?** The encrypted token never leaves your device, so an attacker would need your device first. Even so, use a long passphrase; short ones can be guessed offline if the device is stolen. Revoke the token in GitHub if a device is lost.
