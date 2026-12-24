// jaskFit's public pages: the front page and the privacy policy Google Play links to. When what the app sends changes
// (src/services/off.ts, catalog.ts, foodShare.ts, labelScans.ts), the policy changes with it.
const MAIL = "jaskfit@jask-aran.com";
const shell = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark"><title>${title}</title><style>
*{box-sizing:border-box}body{margin:0;background:#131416;color:#e8e9eb;font:17px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:38rem;margin:0 auto;padding:clamp(3rem,12vh,8rem) 1.5rem 3rem}h1{font-size:clamp(2.6rem,9vw,4.2rem);line-height:1.02;letter-spacing:-.035em;margin:0 0 1.2rem;font-weight:650}.policy h1{font-size:2.2rem}
h2{font-size:1.1rem;margin:2.4rem 0 .4rem}p,li{color:#b6b9be;margin:.5rem 0}ul{padding-left:1.1rem}a{color:#e8e9eb;text-underline-offset:.2em}
dl{margin:3rem 0;border-top:1px solid #2a2c30}dl div{display:grid;grid-template-columns:7rem 1fr;gap:1rem;padding:1rem 0;border-bottom:1px solid #2a2c30}dt{font-weight:600}dd{margin:0;color:#b6b9be}dt i{display:inline-block;width:.55rem;height:.55rem;border-radius:50%;margin-right:.6rem}
footer{margin-top:4rem;font-size:.9rem;color:#8b8f96;display:flex;gap:1.4rem;flex-wrap:wrap}footer a{color:inherit}@media(max-width:26rem){dl div{grid-template-columns:1fr;gap:.2rem}}
</style></head><body><main>${body}<footer><a href="/">jaskFit</a><a href="/privacy">Privacy</a><a href="mailto:${MAIL}">${MAIL}</a></footer></main></body></html>`;

export const front = shell("jaskFit", `<h1>Food, weight and training in one log.</h1><p>For Android. Coming to Google Play.</p>
<dl><div><dt><i style="background:#d65c88"></i>Food</dt><dd>Scan a barcode, weigh a portion, or cook a pot and eat from it all week.</dd></div>
<div><dt><i style="background:#c69612"></i>Training</dt><dd>Sets, rest times and records, with drawings that show how exercises are done.</dd></div>
<div><dt><i style="background:#4aa3d2"></i>Weight</dt><dd>Weigh-ins, progress photos and a goal with a daily budget.</dd></div></dl>
<p>Free. Trends, which charts it all over time, is a subscription after 30 free days.</p><p>Your log stays on your phone. No account, no ads.</p>
<p>jaskFit isn't a medical device and doesn't give medical advice. Talk to a doctor before changing how you eat or train for a health reason.</p>`);

export const privacy = shell("Privacy · jaskFit", `<div class="policy"><h1>Privacy</h1><p>24 December 2026</p>
<p>What you log in jaskFit stays on your phone. There's no account, no advertising and no tracking, and nothing is sold.</p>
<h2>Kept only on your phone</h2><p>Meals, recipes, weigh-ins, body details, progress photos, workouts, goals and settings. If Android's own backup is on, Google may keep a copy in your Google account, under Google's terms. A backup file you make goes only where you save it.</p>
<h2>What leaves your phone</h2><ul>
<li><b>Barcodes you scan</b> that the app doesn't know are looked up at <a href="https://world.openfoodfacts.org">Open Food Facts</a>, which sees the barcode and your internet address.</li>
<li><b>Foods you type in</b> are sent to jaskFit: name, brand, nutrition figures and serving sizes. Not when, or how much, you ate. One with a barcode is shared, so the next person's scan finds it; one without isn't shown to anyone else.</li>
<li><b>Exercises you create</b> are sent to be considered for the shared list: name, body part and equipment. Not your workouts.</li>
<li><b>Photos of nutrition labels</b> are sent only if you turn on Send label photos in Settings, to improve how labels are read. With each go the barcode, the text the phone found and the food you saved.</li></ul>
<p>These three carry a random number made on your phone, so mistakes and misuse can be dealt with. It isn't linked to your name, email or phone.</p>
<ul><li><b>Updates, food lists and exercise drawings</b> are downloaded from jaskFit's site, which, like any website, sees your internet address.</li>
<li><b>Text and barcodes in photos</b> are read on your phone by Google's ML Kit. The pictures don't go to Google, but ML Kit may send Google information about how it performs and the device it runs on.</li></ul>
<h2>Permissions</h2><ul><li><b>Camera:</b> scanning barcodes and labels, and taking progress photos.</li><li><b>Notifications:</b> reminders and the workout in progress.</li></ul>
<h2>Subscriptions</h2><p>Google Play takes the payment. jaskFit learns only whether a subscription is active, and keeps that on your phone.</p>
<h2>Where it's held</h2><p>What's sent to jaskFit is held by Cloudflare, its hosting provider, and sent encrypted. Foods and exercises are kept as long as the shared lists are. Label photos are kept until they're no longer needed to improve reading.</p>
<h2>Deleting it</h2><p>Uninstalling the app deletes what's on your phone. To have something you sent deleted, email <a href="mailto:${MAIL}">${MAIL}</a> with the barcode or exercise name and roughly when you sent it.</p>
<h2>Children</h2><p>jaskFit isn't meant for anyone under 16.</p>
<h2>Changes and questions</h2><p>Changes to this policy appear here, with a new date. Questions and complaints: <a href="mailto:${MAIL}">${MAIL}</a>.</p></div>`);
