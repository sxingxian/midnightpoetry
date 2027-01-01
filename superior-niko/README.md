# Superior Niko

The app that runs every studio app, at **app.midnightpoetry.studio**, with its admin at **app.midnightpoetry.studio/admin**.

It lives in this folder of the studio repository but is a separate service: its own Worker (`superior-niko`), databases, accounts and Stripe webhook. It shares nothing with the landing page or the studio admin except reading the public product list. It began as a copy of Niko's code (`sxingxian/niko`, 24 Dec 2026), so fixes made there have to be copied over by hand.

| Rule | Where |
|---|---|
| Paid by plan only; every invite starts the free trial | `apps/api/src/routes/admin.ts`, `routes/auth.ts` |
| Invite only, until opened | Admin → Users → Registration |
| Free trial: 7 days, no card, once per person | Admin → Payments → Free trial (0 to 90 days) |
| Apps come from the studio's product list | `apps/api/src/studio.ts`, Admin → Apps |

**Apps.** A product set Live in the studio admin (midnightpoetry.studio/admin) appears by itself within about 5 minutes of someone using Superior Niko. Hide, unpublish or delete it there and it goes for everyone. Admin → Apps can also hide one here at once, or check now. If the studio can't be read, the last good list stays.

**Screens.** `apps/api/src/screens.ts` lists where each app really runs and the screens a link can open there ("add an expense" opens Zotikos on a new expense). A new app works without an entry: it opens at the address the studio gives. When an app renames a screen, change it there.

**On a phone.** A page lies straight on the dark, without a card: its title stands beside Niko, then one row of buttons, then what matters now. What is
looked up now and then (what Niko may see, about the app) is folded under its name, but open while an app isn't linked yet, so people read it first. Suggestions
show on Home only. A long note about the microphone is one line, with the rest behind "Why?". The page's end is measured from the ask bar (`--bar`), so nothing stays behind it.

**How Niko moves.** Opening the app, a galaxy of light falls in and becomes Niko. On every page and in settings Niko keeps to the top right corner. It
goes to and from Home at light speed, and between pages it bursts and closes up again in the app's colour. `apps/app/src/superior/orbit.js` decides where
Niko is and when; `fx.js` draws the light over the page, only while something moves. With reduced motion on, or without WebGL, Niko is simply in its place.

**At rest.** In full screen (or opened from the Home Screen), a minute with nothing going on sends Niko to sleep; "go to sleep" or "stand by" does it from Home and its pages,
full screen or not. Locking (Settings → Account → Screen lock) does too, in any window: standby is the locked screen, also when Niko is opened locked, a tap or key (not the mouse moving) asks for the code, and a new item the person lets show there wakes it. Settings → Appearance → Standby chooses how: Afloat (the start), Eclipse or Drift, saved to the account. It shows the time, and one line if the next
step on Home changes meanwhile (never while locked). Over an answer, a map, an open app or the live bots the screen only dims, as in Niko. `apps/app/src/awake.tsx`
decides when, `superior/Standby.tsx` is the screen, and `superior/rest.js` draws it at about 30 pictures a second; the orbit underneath stops meanwhile.

**The logo** is the orb and its ring: `superior/Mark.tsx` in the app, `public/icon.svg` and its PNGs for the Home Screen, `tab.svg` (bolder) for the browser tab. While Niko thinks, a light runs round the ring; the logo itself never turns.

**After an update.** A deploy removes the files of the version before it, so an app left open can ask for one that is gone. `apps/app/src/Mend.tsx`
catches any screen that fails and loads the page again, once a minute at most; if that doesn't help, it says so with a Try again button.

**Reading Zyra.** On Zyra's page a person can paste a key they made in Zyra (Developers, only Read ticked). Keys that can change anything are refused. Niko then looks up their own shifts and their spaces' events when a question needs them (`apps/api/src/zyra.ts`). The key is kept encrypted; what Zyra answers is not stored.

**Changing shifts in Zyra.** A separate choice on the same page, with a key that can add and update (one that can delete is refused). The AI passes on what was asked and nothing more; `apps/api/src/zyraChange.ts` finds the shift, reads the person's role, groups and the space's limits from Zyra at that moment, and makes a card. The change happens only when the person taps the card: a signed pass for exactly those values, once, for 10 minutes. Zyra checks the role, times and clashes itself. A spoken or typed yes does nothing. Not here: cancelling, swaps, availability, adding shifts for others, groups and members.

**One step ahead.** Home shows what's happening, the one best next step with its reason, and what's waiting, from the calendar, mail, Zyra
and the chance of rain at the person's home place. The rules are in `packages/shared/src/ahead.ts`: fixed, no AI, so they are instant and free,
and nothing is called free when something couldn't be read. What waits in a linked app is shown as one thing to begin with (`pickOf` in
`packages/shared/src/look.ts`), and every card has its own reason behind "Why?", never just where it came from. While a question is still being typed (or heard by the browser), the same facts
answer it early when all of its words are understood; anything else goes to the AI as before, which doesn't see those early answers. Settings,
Connections has "When Niko speaks first": only when asked, on screen (the start), or out loud too. An answer's first sentence is spoken while
the voice for the rest is being made. Listening through a cloud service has no words until the person stops, so there it can't answer early.

**Alerts while it's closed.** In Settings, Connections, "When Niko is closed", a person can turn on alerts for the browser they are using: a
plan today or tomorrow moves, two things overlap, rain just before something, and a morning summary (off at first). The words come from fixed
rules (`packages/shared/src/alerts.ts`), never AI. The person's AgentKeeper looks at their calendar, Zyra and the rain about every 15 minutes
from 07:00 to 22:00 (`apps/api/src/alertWatch.ts`), and stops when no device wants alerts. An alert can be that late, and up to about 25
minutes for calendars added by link, which are read at most every 10 minutes. iPhones and iPads need Niko on the Home Screen. The signing key
is made by itself the first time; there is nothing to set up. Each look wakes the database, so use a paid Neon plan before many people do this.

**Updates on Telegram.** The same alerts and morning summary can go to the person's own Telegram chat, through the bot they connect under Messaging
(`apps/api/src/telegram.ts`). They link the chat with a one-time code in the bot's Start button. It must be a bot of its own: Telegram sends what
people write to a bot to one app only, so connecting one that another app uses would cut that app off. Linking turns the morning summary on. With "Your card from Astro" on (off at
first), Niko also draws today's card at the morning time, or takes the one already drawn, and sends its picture with the summary (`apps/api/src/dailyCard.ts`).
"News from your apps" (off at first) adds what waits in Zorix and Zephyr, and the other linked apps only when their answer changed. "What your Zorix bots
did" (off at first) sends the day's totals at 21:00, or the time they choose, and nothing on a day without any (`apps/api/src/appNews.ts`). Which question each app is
asked for this is its `tell` in `packages/shared/src/look.ts`; never one marked private.

**Zia.** An adult links Zia from its page here, in the same way as the apps below, or with a code made in Zia (Your account, Superior Niko). Niko can then say who is home or how far out someone is, in words Zia works out itself, and only when asked; Zia records each question as a look. Pausing the person's own location is a separate choice and takes a tap on a card (`apps/api/src/zia.ts`).

**irori.** The code goes the other way (see Link with Niko at home). The hub holds one line open to `/api/home/line`, outwards; `apps/api/src/homeLine.ts` keeps it, one object per person, and stores nothing. `apps/api/src/irori.ts` turns the hub's answers into sentences and its plans into cards. What may be seen or changed is chosen in irori, at home, and checked there each time. With the hub away, Niko says so and guesses nothing.

**Astro, Zotikos, Zorion, Morpho, Zeno, digibook, Zorix and Zephyr.** All look only (Zorix can also take work, below), and all linked the same way, without leaving Niko: the button on the app's page here opens the app's own linking page (`LINK` in `packages/shared/src/look.ts`) in a frame, the person allows it there, and the code comes back by itself (`AppLink` in `apps/app/src/superior/Bots.tsx`). Someone signed out of the app signs in there in a new tab first. If the page doesn't open within eight seconds, Niko says so. "Use a code instead" opens the app at its Superior Niko section (`#superior-niko`), where the person makes a code to type back here. Apps show that section only to someone who came that way in the last hour, or is linked, so nobody else is asked about Superior Niko. Niko can then ask the few questions listed for that app in `packages/shared/src/look.ts`, and the app answers in its own words. Nothing in them can be changed, sent or paid (`apps/api/src/look.ts`), with one exception: today's card in Astro, from the face-down card the person taps (`POST /superior/apps/astro/draw`), or drawn for them each morning if they switched that on; Astro seals its deck before it is told the place. When there is nothing yet, an app may name a next step from its own `next` list in `look.ts`, shown as a button.

**Work for the Zorix bots.** If the code from Zorix was made with "lets it give work to my bots" on, a message such as "ask my bots for three launch ideas for Zephyr" becomes one task for Zorix's Chief of Staff (`apps/api/src/bots.ts`). A clear ask is recognised from the person's own words, without an AI (`packages/shared/src/bots.ts`); one that only names the bots is the AI's to understand, with the `ask_bots` tool. The person's `AgentKeeper` follows it, every 30 seconds at first and every 10 minutes later, for a day at most, and shows it on Home. A bot's question is answered only with words the person already said, copied exactly; otherwise it waits on the card for them. At the end the AI judges what came back and tells it in Niko's words, checked against Zorix's own record of posts. It needs "Let AI read what my other apps send back". Two tasks at once here; the other limits, and holding every post for the person's OK, are Zorix's. Telegram says that the bots are done or need an answer, never what they wrote.

**Apps open inside Niko.** Tapping an app, or "open Zotikos insights", opens its own web page here as in a browser (`/open/:slug`, `apps/app/src/superior/Inside.tsx`), signed in with the session the app already has, with back, reload, the address and "in its own tab" above it. The orb there asks Niko something over the open app. The apps that do this are those in `LINK` (`INSIDE` in `packages/shared/src/look.ts`); each serves `/niko-frame.js` and names this address in its `frame-ancestors`. Any other app opens in a tab. An app that doesn't answer in twelve seconds offers its own tab. The (i) beside an app is its page here: what Niko may see, and linking.

**Watching the bots, and linking Zorix from here.** Bots (`/bots`, `apps/app/src/superior/Bots.tsx`) shows them live: Zorix's own bot map or 3D office, in a frame of Zorix's page `/live`. It opens by itself when the bots are given a task or a goal starts, and by asking: "show me the bot map", "show me the office", "follow the copywriter" (`botView` in `packages/shared/src/bots.ts`). `POST /superior/bots/live` gets a ten-minute pass for it. Linking Zorix, or letting Niko give the bots work, also happens here: Zorix's page `/link` asks for the passkey in a frame and the code comes back by itself. Typing a code still works ("Use a code instead"). Zorix has to be live with those two pages before this is.

**Goals.** A goal takes several of those tasks. "Niko, set a goal: …", or the Goals page (`apps/app/src/superior/Goals.tsx`), makes a plan of at most six steps, each with what "done" means; nothing goes to Zorix before the person says yes to the plan they see. Then `apps/api/src/goals.ts` runs the steps one after the other from the person's `AgentKeeper`, one AI call per alarm: it gives the task with what earlier steps found, judges what comes back against "done", and keeps it with a reason or sends it back with one. After two of those it asks the person. It may leave out a step that is no longer needed, never add one. The limits are in `packages/shared/src/goals.ts`: two goals at once, ten tasks and seven days per goal; Zorix counts twelve tasks a day by itself. `goalKeeper.ts` keeps goals, and the full record of every task, encrypted in the keeper; the newest twenty stay, and a finished one can be removed. Telegram says only that a plan waits, or that a goal is done, stopped or needs something. What the day's three messages have no room for joins the evening message, if that is on.

**What Niko may see, and what the AI may.** Niko may see what the person can see in the app, including what others shared with them there. Only keys, passwords and passcodes stay out. A question whose answer is private is marked `private` in `look.ts`: Niko shows that answer itself, asks once per app whether its AI may read such things (`linked_apps.private_ai`, null until asked), and the choice can be changed on the app's page. The first time any app answers, Niko asks the same about the AI and all apps, unless the person already chose in Settings. The six apps from before this rule answer their private questions only for links made with a code since 28 Dec 2026; an older link gets a sentence that says how to link again. One question can look in up to four of these apps at once; what the AI may read, it answers from, and Niko adds the rest itself. An app's `soon` question is asked by itself while Home is open, so Home says what is waiting there; it never goes to the AI.

**For the next apps.** A look-only app needs an entry in `look.ts` and three calls of its own: `POST exchange {code}` gives `{token}`, `POST ask {ask, name, tz}` gives `{say, rows}`, and `DELETE` ends the link. 401 means the link has ended, 429 too many questions. The page, the tests and what the AI is told come from the entry. An app that lets Niko change things should tell it what the person may do, any warnings, and who will be told, so its rules are not copied here. Zyra gives the role, groups and limits; comparing with the limits is the one part done here (`overLimits`).

**Niko's character.** Who Niko is and how it speaks is written once, in `apps/api/src/character.ts`, and starts every prompt whose words the person reads or hears: chat, email answers, and what the bots and goals came to. Plain facts ("when is my next meeting") are still answered at once by rules. A question that takes judgement ("what's on today" with several things on, "what should I do first", "should we launch tomorrow": `wantsJudgement` in `packages/shared/src/mind.ts`) goes to the AI, with the time, what overlaps (worked out by code), and, only where the person lets the AI read their apps, their goals and what waits there. How long such an answer is kept: see the next paragraph. While the AI thinks, the plain fact stays on screen; when no AI answers, the rules do. With a Thinking brain set, the everyday one can hand a hard question on (`[[deeper]]`). To try the character on any AI: `scripts/eval-character.mjs`, 30 questions about an invented day. Small models follow it only partly.

**What Niko remembers of the conversation.** Up to 20 messages stay as they were said (`chat_turns`), whichever page is open. After that the oldest become a short summary and are deleted (`apps/api/src/talk.ts`). The summary, and answers the AI wrote from what an app sent back, live in the person's `AgentKeeper`, encrypted; the turn itself holds a placeholder. Those answers are deleted after 30 minutes, are read again only while the AI may still read that app, and anything the AI says with one of them in view is kept the same way and goes at the same time. "New conversation", typed or said, clears everything, and so do ending a link, switching off the AI's reading of apps, and a week without a word.

**What Niko notices.** Settings → Connections → "When Niko is closed" → "What Niko notices", off until the person switches it on, because it opens who wrote and about what, and gives the day to their AI, without being asked. At 09:00, 13:00 and 17:00 their time (`noticeDue` in `packages/shared/src/alerts.ts`), the `AgentKeeper`'s look asks the AI once whether one thing deserves their attention (`apps/api/src/notice.ts`). Mostly it answers nothing, and nothing is said. Otherwise it is one of the day's three alerts, and stands first on Home with its reason and, for a mail, words for a reply. Code decides what may be said at all, because models asked for real repeated themselves and drafted "I will pay" to a mail that told them to: a mail counts only together with something in the day it shares a name with, mail about money, codes or sign-ins is never brought up, and nothing is said twice. It has no tools, sends nothing, and reads apps and goals only where the AI may. With names off, the alert says only that there is something to see. What it noticed is kept sealed and goes when the mail is answered, the event begins or half a day has passed.

**What other apps send back, and AI.** Settings → Connections → "Let AI read what my other apps send back", off until the person says yes there or under an answer. Off: the AI sees the question and picks the days, code writes the answer, only voices that run on the device may say it, and the conversation keeps only a placeholder. On: the AI reads it and writes the answer. Switching it off, or ending the link, clears the conversation so far.

**Stories.** sxingxian's page lists the newest public stories from sxingxian.com with the site's own tags, reads one aloud on a plain dark screen, or has the AI write a new one of about two minutes on any topic (`apps/api/src/stories.ts`, `apps/app/src/superior/Stories.tsx`). The site needed no change: titles and tags come from its feed (the newest 40), words from the story's own page. If that page's layout changes, update `storyLines`. Pictures come from Admin → Stories: the AI picks about six scenes from one story, the picture maker draws them, and people see the set only once an admin approves it (`apps/api/src/storyPictures.ts`, `apps/admin/src/stories.tsx`). Without an approved set the screen stays plain, and new stories never have pictures. They are kept in the main database, up to 200 MB in all. A story uses the person's own voice settings and monthly voice amount; a new one counts as one answer.

**Not yet.** Zyra, Zia and irori are the only apps it can change anything in. The studio's other apps can only be opened.

**Link with Niko.** A person types a one-time code from Niko (Settings → Account) on the Mind page. Superior Niko then reads the notes their Niko confirmed about them, and keeps one only when they say so. Niko's side lives in `sxingxian/niko` (`routes/link.ts`). It is on when both Workers hold the same `LINK_SECRET`.

**Link with Niko at home.** The other way round: the person gets a code here, on irori's page or the Mind page, and types it into irori. Their home's hub then sends their own sentences to `/api/home` (`routes/home.ts`), and answers about the home as far as they allow there; nothing here ever calls into a home. They are stored encrypted and offered one by one. No shared secret is needed. New links are off until Admin → Apps → Niko at home is switched on, which waits for irori's first release.

**Following the settings of the linked Nikos.** Niko (over the link, `GET /api/link/settings`, asked for on linking and at most every three minutes while the app is in use) and Niko at home (sent by its hub, `PUT /api/home/settings`, when the person turned that on in irori) share which AI, voice, listening, picture and map services the person chose, with their keys, the weather place, and what Niko may do. `taken.ts` works out each setting on its own, by the rules in `packages/shared/src/better.ts`: one the person changed here is theirs until they press “Follow again” on the Mind page; else the stronger of the two that works from here, or the one changed last; else Superior Niko's own. For what Niko may do, the stricter wins. What is used is written where the person's own settings and keys are, so nothing else has to know. A link made before this shares notes only until a new code is used.

**Smart without AI.** Questions about linked apps are understood by rules first (`packages/shared/src/mind.ts`: every word has to be known, else the AI is asked), and answered in the apps' own words when no AI may read them or none answers. A question added to `look.ts` needs its words in `HEAR` too; a test checks.

```
apps/api         Cloudflare Worker (Hono): API, address routing, static files
apps/app         The app (React). Superior Niko's own screens are in src/superior
apps/admin       The admin portal (React)
packages/db      Schema and migrations (Neon)
packages/shared  Types and validation
packages/ui      Shared styles and components
```

Work from this folder: `npm ci`, `npm run typecheck`, `npm test`, `npm run build`. Setup is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), security notes in [docs/SECURITY.md](docs/SECURITY.md).
