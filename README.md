# FitFuel

FitFuel is a static, offline-ready nutrition tracker built with plain HTML, CSS, and JavaScript. Everything runs in the browser with no build step and no backend server.

Live app: [ymii1.github.io/FitFuel](https://ymii1.github.io/FitFuel/)

![Version](https://img.shields.io/badge/version-2.0.0-1b5e43)
![PWA](https://img.shields.io/badge/PWA-installable-1b5e43)
![Stack](https://img.shields.io/badge/stack-HTML%20%7C%20CSS%20%7C%20Vanilla%20JS-6ba88e)
![License](https://img.shields.io/badge/license-MIT-52525b)

## What it does

Log meals by date and organize them into Breakfast, Lunch, Dinner, and Snack. You can edit or delete any entry, copy all meals from the previous day in one click, pick serving sizes in grams, kilograms, ounces, or milliliters from a searchable food library, or search packaged foods and barcodes live through Open Food Facts with no API key required. Custom and online foods save to My Foods automatically.

The dashboard also tracks daily water intake, macro targets (protein, carbs, and fat), a weekly meal planner where any planned slot can be logged in one click, weight history, and 7-day calorie averages. All data stays in `localStorage` and can be exported or restored as a JSON file from the Progress Tracker tab.

If you add a free Google Gemini API key, you can describe meals in chat, upload a food photo to estimate calories and macros, or generate a 7-day meal plan matched to your calorie target. Chrome and Edge users can also dictate meals with voice input.

The standalone Nutrition Calculator computes TDEE, BMI, and a 30/40/30 macro split using the Mifflin-St Jeor equation and sends those targets straight to your dashboard.

## Run locally

Serve the project folder with any static HTTP server:

```bash
# Using Python
python -m http.server 8000

# Or using Node
npx serve .
```

Open `http://localhost:8000` in your browser.

## Deploy to GitHub Pages

1. Push this repository to GitHub.
2. Open Settings, then Pages.
3. Under Build and deployment, select Deploy from a branch, pick `main` and `/ (root)`, and save.
4. Your app will be available at `https://<your-username>.github.io/FitFuel/`.

## Setting up Supabase cloud sync (optional)

By default FitFuel works offline in local browser storage. To enable real email/password accounts and automatic cross-device cloud sync on the free Supabase tier:

1. Create a free project at [supabase.com](https://supabase.com).
2. Open the SQL Editor in your Supabase dashboard and run [supabase/schema.sql](supabase/schema.sql). This creates the `user_kv` table with strict Row Level Security (RLS) so each user can only read or write their own rows.
3. In **Project Settings -> API**, copy your **Project URL** and **Anon / Publishable Key**, paste them into `js/supabase-config.js`, and push to GitHub.

## Setting up AI features (optional)

AI meal chat, photo estimation, and the weekly plan generator call Google's Gemini API directly from the browser:

1. Create a free API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. On the dashboard, open the settings icon inside the AI Meal Chat & Photo Log card and paste your key.
3. The key is saved in your browser's `localStorage` and never leaves your device except when calling Google's API.

## Project structure

```text
FitFuel/
├── index.html          # Landing page and onboarding
├── dashboard.html      # Main tracker dashboard
├── calculator.html     # TDEE, BMI, and macro calculator
├── about.html          # About page and FAQ
├── styles.css          # Warm Tactile Light stylesheet
├── auth.js             # Local account auth (SHA-256) and modal injection
├── sw.js               # Service worker (network-first code, cache-first media)
├── manifest.json       # PWA manifest
├── js/
│   ├── storage.js      # Local-timezone storage, target sync, JSON backup
│   ├── dashboard.js    # Calorie counter, water, Quick Add, planner, charts
│   └── ai.js           # Gemini photo/text chat, weekly plan generator, mic test
└── icons/              # PWA icons
```

## License

Licensed under the MIT License. See [LICENSE](LICENSE) for details.
