# FitFuel

**FitFuel** is a lightweight, zero-build Progressive Web App (PWA) for daily nutrition tracking, macro visualization, hydration monitoring, meal planning, and AI-powered text/photo meal logging.

![Version](https://img.shields.io/badge/version-2.0.0-brightgreen)
![PWA](https://img.shields.io/badge/PWA-installable-4a3f5c)
![Zero Dependencies](https://img.shields.io/badge/stack-HTML%20%7C%20CSS%20%7C%20Vanilla%20JS-9DC0BC)
![License](https://img.shields.io/badge/license-MIT-blue)

## Features

- **Calorie Counter & Date Navigation**: Switch between any date, group meals by **Breakfast / Lunch / Dinner / Snack**, and edit or delete logged items anytime.
- **Searchable Quick Add & Serving Modal**: Filter and search 40+ built-in foods (plus your own custom foods) with serving, gram, kg, oz, and ml scaling.
- **Daily Hydration Tracker**: Track water intake in ml & glasses against a daily target.
- **AI Meal Chat & Photo Logging (Google Gemini)**: Describe what you ate or snap/upload a food photo to estimate calories and macros, remove unwanted items, and log in one click.
- **Voice Meal Logging**: Dictate meals hands-free using the Web Speech API (Chrome/Edge).
- **Nutrition Breakdown**: Interactive macro donut chart with persisted Protein / Carbs / Fat targets.
- **Nutrition Calculator → Dashboard Sync**: Calculate TDEE, BMI, and macros (Mifflin-St Jeor) and apply them directly to your dashboard.
- **Weekly Meal Planner + AI Week Generator**: Plan Mon–Sun meals, auto-generate a personalized 7-day plan with Gemini, and log any planned meal in one click.
- **Progress Tracker & JSON Backup/Restore**: Track weight trends, logging streaks, 7-day calorie averages, and export/import your full data as JSON.
- **Offline-Ready PWA**: Installable on mobile & desktop with network-first caching for fresh updates.

## Run Locally

No build step or `npm install` required — serve the folder with any static server:

```bash
# Using Python
python -m http.server 8000

# Or using Node (npx)
npx serve .
```

Then open `http://localhost:8000` in your browser.

## Deploy to GitHub Pages

1. Push this repository to GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, and click **Save**.
4. Your PWA will be live at `https://<your-username>.github.io/FitFuel/`.

## Setting Up AI Features (Optional)

FitFuel's AI Meal Chat, Photo Logging, and AI Weekly Meal Planner use Google's free Gemini API directly from your browser:

1. Get a free API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. In the FitFuel Dashboard, click the **⚙️** icon in the **AI Meal Chat & Photo Log** card and paste your key.
3. Your key is stored only in your browser's `localStorage` and is never committed to GitHub.

## Project Structure

```text
FitFuel/
├── index.html          # Landing page & onboarding
├── dashboard.html      # Main tracker dashboard
├── calculator.html     # TDEE, BMI & macro calculator
├── about.html          # About page & FAQ
├── styles.css          # Mobile-first responsive stylesheet
├── auth.js             # LocalStorage auth (SHA-256 hashed) & modal manager
├── sw.js               # Service worker (network-first code, cache-first media)
├── manifest.json       # PWA manifest
├── js/
│   ├── storage.js      # Local-timezone storage, target sync, JSON backup & markdown
│   ├── dashboard.js    # Calorie counter, water, Quick Add, planner & charts
│   └── ai.js           # Gemini multimodal photo/text chat, AI planner & mic test
└── icons/              # PWA app icons
```

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE) for details.
