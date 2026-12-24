# Store listing

Play Console: Grow users, Store presence, Main store listing. Limits: name 30, short 80, full 4000.

**App name**

    jaskFit

**Short description**

    Food, weight and training in one log. Scan, cook, lift and see the trend.

**Full description**

    jaskFit keeps food, weight and training in one place, and works without an account or reception.

    FOOD
    • Scan a barcode, read a nutrition label with the camera, or search Australian food data
    • Weigh a portion, or make a quick estimate when you can't
    • Save recipes, cook a pot, and eat from it through the week
    • See calories, protein, carbs and fat for the day

    WEIGHT AND GOALS
    • One-tap weigh-ins with a smoothed trend
    • A goal with a date and a daily budget that follows what you actually burn
    • Progress photos

    TRAINING
    • Log sets with a rest timer that keeps going in your notifications
    • Templates, training history and personal records
    • Drawings that show how exercises are done

    YOUR DATA
    Your log stays on your phone. Sign in only if you want it on more than one; it's locked on your phone before it's sent, so we can't read it. Save everything to a file whenever you like. No ads.

    JASKFIT PRO
    The app is free. Trends, which charts weight, energy, macros, training and habits over time, is free for your first 7 days with no card. After that it needs jaskFit Pro, a monthly subscription billed by Google Play (A$2 in Australia; Google Play shows your price). It renews until you cancel it in Google Play.

    jaskFit isn't a medical device and doesn't give medical, dietary or training advice. Talk to a doctor before changing how you eat or train for a health reason.

    Terms: https://jaskfit.jask-aran.com/terms
    Privacy: https://jaskfit.jask-aran.com/privacy

**Release notes (first release)**

    The first version of jaskFit.

## Store settings

| Field | Value |
|---|---|
| App or game | App |
| Free or paid | Free |
| Category | Health & Fitness |
| Email | jaskfit@jask-aran.com |
| Website | https://jaskfit.jask-aran.com |
| Privacy policy | https://jaskfit.jask-aran.com/privacy |
| Default language | English (Australia) |

## Graphics

| Slot | File |
|---|---|
| App icon (512×512) | `store/icon-512.png` |
| Feature graphic (1024×500) | `store/feature-1024x500.png` |
| Phone screenshots, in order | `store/screenshots/1…6` |

Remake them with `node --import ./tests/register.mjs store/make.mjs` (preview running). The data in them is made up.

## The app and the subscription

- App bundle: `release/jaskfit-<version>.aab`, built by `scripts/play.sh`. Package name `com.jaskfit.app`, which can't change after upload.
- Keep Play App Signing on (the default). The upload key is `~/.config/jaskfit/upload.keystore`: back it up.
- Upload to **Internal testing** first, then **Closed testing** (12 testers for 14 days).
- Monetize, Subscriptions: product id `pro`, name jaskFit Pro, one auto-renewing base plan `monthly`, A$2.00. **No free-trial offer**: the app runs the free week itself.
