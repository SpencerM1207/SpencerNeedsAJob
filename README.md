# Spencer Marchant, personal site

Three pages (About, Projects, In progress) built with plain HTML, CSS and JavaScript. There's no framework and no build step, and nothing to install. All of the text lives in three JSON files in `data/`, so updating the site means editing data, not code.

## Run it on localhost

You need Node 18 or newer (`node -v` to check).

```sh
cd ~/PersonWebsite
npm start
```

Then open **http://localhost:4000**. Press `Ctrl+C` in the terminal to stop it. If port 4000 is taken, run `PORT=5000 npm start`.

While `npm start` is running, the In progress page shows **Local edit mode**. Visitors to the live site never see it.

No Node? `python3 -m http.server 4000` also serves the site (view only, no editor). Double-clicking `index.html` won't work, because browsers block a page opened from disk from reading the data files.

## Share it on your Wi-Fi

To let phones and laptops on the same network open the site, run this instead of `npm start`:

```sh
npm run lan
```

The terminal prints the addresses to give people, for example:

```
On the same Wi-Fi, other devices can open:
  http://192.168.1.23:4000
  http://spencer.local:4000
```

- **The number always works.** It can change when you rejoin the network, so check the terminal each time.
- **`spencer.local` is the easy one to tell people.** Your Mac announces it while the server runs, and iPhones, Macs and most Windows and Android devices can find it. If a device can't, use the number. To pick a different name, run `SITE_NAME=marchant npm run lan`. To turn the name off, run `SITE_NAME= npm run lan`.
- **Only your Mac can edit.** Other devices get the plain public site, with no edit mode, and the server ignores save requests from them. Keep editing at http://localhost:4000.
- **The first time,** macOS asks whether `node` may accept incoming network connections. Choose Allow.
- **If it won't load on another device,** the network is probably blocking devices from talking to each other. Campus and guest Wi-Fi usually do this. Try your phone's hotspot with both devices on it, or put the site online (below) for a link that works anywhere.

## What's where

| Path | What it is |
|---|---|
| `index.html` | The page shell: the workspace bar (tabs), the wallpaper canvas, footer |
| `data/profile.json` | Everything on the About page |
| `data/projects.json` | Certifications, project groups and projects |
| `data/in-progress.json` | The In progress page |
| `assets/css/site.css` | All styling, including print and phone layouts |
| `assets/js/app.js` | Reads the JSON and builds the three workspaces and their windows |
| `assets/js/wallpaper.js` | Draws the topographic wallpaper (change `SEED` for a different map) |
| `assets/whoop.svg` | The pixel-art whoop (hero, bar logo and favicon), generated as 32 by 32 pixels |
| `assets/js/editor.js` | Local edit mode (only loads on localhost with `npm start`) |
| `assets/fonts/` | Iosevka (subset to the characters the site uses) and Familjen Grotesk, self-hosted, both SIL Open Font License |
| `server.js` | The local server, zero dependencies |
| `tools/check.js` | `npm run check`, run it before publishing |
| `data/.backups/` | Created on first save. The last 20 versions of each file you save from the editor |

## Updating the In progress page

1. `npm start`, open http://localhost:4000/#in-progress
2. Use **Add item**, **Edit**, **Move up** and **Move down**, **Mark done** or **Delete**.
3. Press **Save changes**. That writes `data/in-progress.json` and sets "Last updated" to today.

Each item has a status: **Working on**, **Up next**, **Paused** or **Idea**. The page groups items by status in that order.

**Mark done** moves a finished item to the Projects page. You pick the group, the finish date and a summary, and after you save, it's removed from In progress and added to `data/projects.json`.

To take the list somewhere else:

- **Export JSON** downloads `in-progress.json`, and **Import JSON** loads one back in.
- **Copy as Markdown** copies the list, ready to paste into a README, Notion or a LinkedIn post.

You can also edit `data/in-progress.json` by hand. One item looks like this:

```json
{
  "id": "goggle-mount",
  "title": "3D-printed goggle mount for a helmet",
  "status": "active",
  "kind": "Hardware",
  "start": "December 2026",
  "summary": "What it is and where it stands, in a sentence or two.",
  "next": "Optional next step.",
  "links": [{ "label": "Source on GitHub", "url": "https://github.com/..." }]
}
```

`status` must be `active`, `next`, `paused` or `idea`.

## Updating About and Projects

Edit `data/profile.json` and `data/projects.json` in any editor. Empty fields are hidden, so you can leave them blank.

- **Photo:** put a square photo in `assets/` (for example `assets/headshot.jpg`) and set `"photo": "assets/headshot.jpg"`.
- **Resume download:** put a PDF in `assets/` and set `"resume": "assets/Spencer-Marchant-Resume.pdf"`. Your resumes have your phone number on them, so think about whether you want that on a public site.
- **GPA:** set `education.gpa` (for example `"3.6"`). It stays hidden while empty.
- **New project group:** add it to `groups` in `projects.json`, then use its `id` as a project's `group`.
- **Featured projects:** set `"featured": true` to move a project into "Selected work" at the top of the Projects page, with its details always open. Three are featured now: the pen test, the Cisco network and the friend finder.
- **Diagrams:** a featured project can have `"figure": { "src": "assets/figures/name.svg", "caption": "..." }`. Draw it as a plain SVG using the classes in the two existing figures (`fig-box`, `fig-line`, `fig-label`, `fig-sub`) and it picks up the site's font and colors. The page strips out anything in an SVG that isn't a drawing element. Add `"motion": "packet"` (a request hops to the last box and the reply hops back) or `"motion": "lora"` (the friend finder's radio and LED ring) to animate a figure. Both are written for their own diagram in `assets/js/details.js`.
- **Links to proof:** each project has a `links` list. Adding a link to a report, write-up or repo is the single best upgrade for the featured projects.
- **Certifications:** add earned ones to `certifications` with a `date`. Anything with `"status": "in progress"` is shown as a pointer to the In progress page instead of a listing.

Run `npm run check` after editing. It catches broken JSON, missing titles, links that aren't http(s) or mailto, projects pointing at groups that don't exist, and any em or en dashes. It also lists optional fields you haven't filled in yet.

## Plan for going live

### Phase 1: localhost (now)

Run it with `npm start`, read every line, and fix anything that's wrong. The content was drafted from your resumes, your LinkedIn and past chats, so you're the final check.

### Phase 2: free hosting on GitHub Pages

With a repository named `SpencerNeedsAJob`, the site lives at **https://spencerm1207.github.io/SpencerNeedsAJob/**. (A repository named exactly `SpencerM1207.github.io` would put it at the shorter https://spencerm1207.github.io instead.) Every path in the site is relative, so it works either way.

1. On GitHub, open **Settings > Emails** and turn on **Keep my email addresses private**, so your commits don't show your personal email.
2. Install GitHub Desktop and sign in. In its **Settings > Git**, pick the email that ends in `@users.noreply.github.com`.
3. Choose **File > Add Local Repository**, pick `~/PersonWebsite`, and when it says the folder isn't a repository yet, choose **create a repository**. Commit everything it lists.
4. Click **Publish repository**, name it `SpencerNeedsAJob`, and untick **Keep this code private** (private needs GitHub Pro; see below).
5. On github.com, open the repository's **Settings > Pages**. Under "Build and deployment", choose **Deploy from a branch**, then **main** and **/ (root)**, and save. The site goes live within a few minutes.

The `.nojekyll` file tells GitHub to serve the files as they are. `server.js` and `tools/` are uploaded too, but GitHub only serves them as plain text and never runs them.

**Staying out of search results:** `index.html` has `<meta name="robots" content="noindex">`, so search engines leave the site out of their results and people reach it only through the link. Delete that line if you ever want it to show up in searches. The repository page on github.com is a separate page and can still show up in searches while the repository is public. To hide it, make the repository private. That needs GitHub Pro, which verified students get free through the GitHub Student Developer Pack. With Pro, Pages keeps serving the site from a private repository.

**Updating it later:**

```sh
npm start                 # edit In progress, press Save changes
npm run check
```

Then in GitHub Desktop, write a short summary, click **Commit to main**, then **Push origin**. The live site updates a minute or two after you push.

### Phase 3 (optional): your own domain

1. Buy a domain such as `spencermarchant.com` from a registrar like Cloudflare, Porkbun or Namecheap.
2. In the repository, go to **Settings > Pages > Custom domain**, enter the domain and save.
3. At your registrar, add the DNS records that GitHub's Pages documentation lists for custom domains.
4. Once GitHub shows the domain as verified, tick **Enforce HTTPS**.

Netlify and Cloudflare Pages work too. Connect the repository with no build command and the repository root as the publish folder.

### Before you share the link

- [ ] Read all three pages and fix anything inaccurate
- [ ] Decide whether to show a GPA, and add Camp Timberlake dates if you want them
- [ ] Add a headshot, and a resume PDF if you want a download link
- [ ] Update the Security+ entry when you pass, by changing `status` to `earned` and adding a `date`
- [ ] Keep or remove the note on "Software and tools" about building those tools with Claude
- [ ] Add a social preview image (1200 by 630 PNG at `assets/og.png`, plus `<meta property="og:image" content="https://spencerm1207.github.io/assets/og.png">` in `index.html`)
- [ ] `npm run check` passes
- [ ] Look at it on your phone, and fly the whoop once to check it feels right on your rates

## Privacy and security

- The site has no cookies, analytics or third-party requests. The font is served from this folder, not Google Fonts.
- No phone number or street address is published, only your email, LinkedIn and GitHub.
- `npm start` listens on 127.0.0.1 only, so nothing else on your network can reach it. `npm run lan` opens the site to your network for viewing, but every `/api/` address answers "not found" to other devices, so only your Mac can save. It rejects requests with an unexpected Host header (DNS rebinding) or a foreign Origin (cross-site saves), can only write `data/in-progress.json` and `data/projects.json`, checks the JSON before writing, and backs up the old file first.
- The page builds everything with `textContent`, never `innerHTML`, so text in the JSON files can't inject markup, and links are limited to http(s), mailto and relative paths.

## Whoop mode

Click **SA disarmed** in the bar, or click the pixel whoop on the About page, to arm it. The flight model uses your real Betaflight setup:

- **Rates:** Actual rates, roll and pitch 70 / 640 / 0.35, yaw 120 / 720 / 0.15, run through the same formula Betaflight uses (`applyActualRates`).
- **Keys:** W, A, S and D (or the arrow keys) are pitch and roll, Q and E are yaw, and Esc lands.
- **Crashes:** hitting a page edge fast flips you over with `>CRASH FLIP<`, and T flips you back (your SD turtle switch).
- **OSD:** voltage from 4.35V with sag, flight timer, R6 25MW, throttle, core temp and SPENCER. Below 3.50V it blinks LOW BATTERY, and at 3.30V it lands.
- **Following:** the page scrolls with you, and whichever window the drone is over takes focus.
- **Easter egg:** fly off the bottom of the page.
- **Phones:** a stick appears bottom left, and dragging on the right yaws.

The code lives in `assets/js/fly.js` and only downloads when someone arms the drone. To change the rates, edit `RATES` at the top of that file.

## Make the wallpaper a real map

The wallpaper draws contour lines from seeded noise. My workspace couldn't download elevation data, so here's how to make it a real map of High Point (or anywhere you fly):

1. Download one Terrarium elevation tile. For High Point at zoom 11, use `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/11/568/804.png`. Save it as `assets/terrain.png`.
2. In `index.html`, set the canvas attributes: `data-terrain="assets/terrain.png" data-label="High Point, NC  35.97 N, 80.00 W"`.

The page then traces your real terrain and shows the label in the bottom corner. Any Terrarium tile works. For other places, find the tile numbers for a latitude and longitude at zoom 10 to 12 with any "slippy map tile" calculator.

## How the design was made

The brief pointed to two articles: Lenny's Newsletter on turning AI into a world-class designer, and Design Bootcamp's 10 best practices for AI design. The first light, minimal version felt empty, so the site was rebuilt around something only you would make: your riced desktop.

- **Concept:** the workspaces in the bar are the tabs. Windows tile with Hyprland-style gaps, and the focused window gets a border that sweeps in once, like `col.active_border`. Real data sits in real tool layouts:
  - experience as `git log --graph`
  - courses as `tree`
  - skills as `pacman`, each linked to the project that proves it
  - current work as `htop` (PIDs start at 1207)
- **Research pass:** a separate research agent read about 25 sources on how AI-made pages look and what makes award-level portfolios and good rices stand out, then reviewed screenshots of this site. Its fixes are in this version:
  - Motion: nothing slides in on scroll. The things that move on their own are small and true to the subject: the hovering whoop, the fleet bobbing (and Ghastly's bubbles), the packet in the network diagram, the LoRa packet every 5 seconds, and the nvim cursor blinking. Loops only run while on screen. Everything else moves once or answers the mouse: the sliding workspace highlight, the pwned stamps, the nvim cursor line, the fastfetch props, htop's selection bar.
  - Color: VYNL pink is the one owner color, cyan is the one counter-accent, and the rest are neutrals, instead of a Catppuccin-style rainbow.
  - Glass: opaque windows instead of frosted glass everywhere.
  - Projects: an `ls -l` listing instead of a grid of identical cards.
  - Chips: no chip clouds.
  - Headlines: the giant name only on About.
  - Status: said once.
  - Whoop mode: added, as the one thing people will remember.
- **Original art:** the pixel whoop is hand-generated (`assets/whoop.svg`, with a stopped-props copy for crashes and for Ghastly). The two project diagrams are hand-drawn SVGs that pick up the site's fonts and colors.
- **Inclusion and privacy:**
  - Every text color passes WCAG AA, and keyboard focus is visible.
  - The tabs work with the arrow keys and support deep links (`#about`, `#projects`, `#in-progress`, `#project-friend-finder`).
  - Reduced-motion users get no ambient animation, and a print stylesheet prints all three pages.
  - The site has no trackers, and the fonts are served from this folder.

Best upgrades still open to you:
- Real proof: a short screen recording of VYNL running on your Mac, and a photo of the three friend finders with their LEDs lit.
- Links to your pen test and Project Chrysalis write-ups.
