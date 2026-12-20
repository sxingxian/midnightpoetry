/**
 * The built-in Try it demos shipped with the site. Each one is a small component in this
 * folder, loaded only when its panel opens. The admin picks one per product and can reword
 * the button, title, intro and panel button; the steps belong to the demo itself.
 */
export type BuiltinDemo = {
  key: string;
  product: string;
  label: string;
  title: string;
  intro: string;
  steps: [string, string, string];
};

export const BUILTIN_DEMOS: BuiltinDemo[] = [
  { key: "zyra-swap", product: "Zyra", label: "Swap a shift", title: "Swap a shift", intro: "A sample team's week. Swap Ben's Tuesday evening session with someone who can take it.", steps: ["Tap Ben's Tue 18:00 session.", "Pick someone to swap with.", "Try Dee: double bookings are blocked."] },
  { key: "zeno-receipt", product: "Zeno", label: "Split a receipt", title: "Split a receipt", intro: "Tap who had each item. Tap more than one name to share it.", steps: ["Tap names on each line.", "Share an item between several people.", "Service charge and tax follow what each person had."] },
  { key: "zora-sky", product: "Zora", label: "Change the sky", title: "Change the sky", intro: "Zora's clock on a car screen, with the weather drawn behind the time.", steps: ["Drag the time from evening to morning.", "Switch between clear, cloud and rain.", "The sky and the clock change together."] },
  { key: "zotikos-settle", product: "Zotikos", label: "Settle a trip", title: "Settle a trip", intro: "Three friends, one trip, spending in yen, euros and dollars.", steps: ["Switch expenses on or off.", "See what each person is owed or owes.", "Settle up with as few transfers as it can."] },
  { key: "niko-morning", product: "Niko", label: "Hear your morning", title: "Hear your morning", intro: "What Niko does when you say its name in the morning. This demo doesn't use your microphone.", steps: ["Tap Niko.", "See the three things that need you.", "Approve or edit the reply. Nothing is sent."] },
  { key: "zorion-middle", product: "Zorion", label: "Find the middle", title: "Find the middle", intro: "Friends start from different places. Zorion finds the middle that keeps the longest trip as short as it can.", steps: ["Add or remove a friend.", "Watch the fair middle move.", "Vote for a place near it."] },
  { key: "morpho-poll", product: "Morpho", label: "Send a poll", title: "Send a poll", intro: "Write a poll once. Morpho shapes it for each chat app and counts every vote in one place.", steps: ["Write the question and the choices.", "See it in Telegram, Discord and Slack.", "Send it and watch one tally fill up."] },
  { key: "irori-house", product: "irori", label: "Walk the house", title: "Walk the house", intro: "A sample home. irori runs on a small hub at home, so the house keeps working when the internet doesn't.", steps: ["Tap rooms to switch their lights.", "Pull the plug on the internet.", "Everything at home keeps working."] },
  { key: "zia-home", product: "Zia", label: "Watch them get home", title: "Watch them get home", intro: "A family's evening on a sample map. Nobody's real location is used.", steps: ["Start the evening.", "Watch each light head home.", "Hold SOS: in the demo, nothing is called."] },
  { key: "digibook-page", product: "digibook", label: "Read a page", title: "Read a page", intro: "A page from a sample book, the way digibook shows it on any screen.", steps: ["Pick a paper colour.", "Make the text bigger or smaller.", "Start read-along and follow each sentence."] },
  { key: "astro-card", product: "Astro", label: "Draw today's card", title: "Draw today's card", intro: "A small sample deck. The shuffle is fixed and fingerprinted before you pick, so you can check it wasn't changed afterwards.", steps: ["Note the fingerprint.", "Pick a face-down card.", "Check the shuffle."] },
  { key: "zephyr-grade", product: "Zephyr", label: "Grade a photo", title: "Grade a photo", intro: "A sample photo. Zephyr grades a whole shoot the same way, then shares it behind a passcode.", steps: ["Pick a look.", "Drag the line to compare before and after.", "Share it: get a 6-digit passcode."] },
  { key: "zorix-day", product: "Zorix", label: "Play the day", title: "Play the day", intro: "A day at the marketing desk. The agents do the legwork; nothing is posted until you say so.", steps: ["Play the day.", "Watch the agents research and draft.", "Approve, edit or reject the post."] },
  { key: "metadosi-code", product: "Metadosi", label: "Get a code", title: "Get a code", intro: "A sample chat with the Metadosi bot on Telegram. Codes only go to verified members of that service.", steps: ["Share a (pretend) phone number.", "Read the latest code for your service.", "Ask for one that isn't yours."] },
];

export const DEMO_KEYS = BUILTIN_DEMOS.map((d) => d.key);

export function builtinDemo(key: string | null | undefined): BuiltinDemo | undefined {
  return BUILTIN_DEMOS.find((d) => d.key === key);
}
