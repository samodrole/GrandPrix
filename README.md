# MotoGP // Constructor Database

Seventy-eight seasons of Grand Prix motorcycle racing, told through the machines that won them.

A cyberpunk-styled interactive data visualization explorer for Grand Prix motorcycle racing constructor history (1949–2026).

**[→ Live project: Machines That Conquered](https://samodrole.com/projects/machines-that-conquered/)**

![Machines That Conquered](machines-that-conquered.png)

Built with **Svelte 4**, **Vite 5**, **D3.js v7**, and **Tabler Icons**.

---

## 🚀 Getting Started

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production (also writes the share pages, card images and sitemap into dist/)
npm run build

# Preview production build
npm run preview
```

### Share pages and card images

`npm run build` runs `scripts/build-share-pages.js` after Vite. It writes a page with its own title, description, canonical URL, JSON-LD and 1200×630 card image for every constructor, notable rider (race winners and riders who crossed between factories), explorer question and story chapter, plus `sitemap.xml`. The paths (`constructor/honda/`, `rider/valentino-rossi/`, `chapter/the-long-reign/`, `question/<id>/`, `explorer/`) are listed in `src/data/sharePages.js`; the app opens the matching view on load. Cards are cached in `node_modules/.cache/og`, so rebuilds only render what changed. `public/.htaccess` serves the matching share page for explorer links with query strings on Apache, so links copied from the address bar get the right card too.

---

## 📁 Project Structure

```
motogp-db/
├── src/
│   ├── data/                    ← ✏️  UPDATE DATA HERE
│   │   ├── constructors.js      ← All 18 constructors (wins, segments, colors…)
│   │   ├── winsTimeline.js      ← Cumulative win keypoints per constructor
│   │   ├── network.js           ← Riders + rider–constructor links
│   │   └── index.js             ← Barrel export
│   │
│   ├── lib/
│   │   ├── components/
│   │   │   ├── AppHeader.svelte         ← Top bar with stats
│   │   │   ├── AppNav.svelte            ← Tab navigation
│   │   │   ├── GanttChart.svelte        ← Activity timeline
│   │   │   ├── WinsChart.svelte         ← D3 cumulative wins line chart
│   │   │   ├── ConstructorCards.svelte  ← Filterable card grid
│   │   │   ├── ConstructorCard.svelte   ← Individual constructor card
│   │   │   ├── NetworkGraph.svelte      ← D3 force-directed network
│   │   │   ├── SectionHeader.svelte     ← Reusable section title
│   │   │   └── Tooltip.svelte           ← Global hover tooltip
│   │   │
│   │   └── stores/
│   │       └── ui.js            ← Svelte stores (active tab, filters, tooltip)
│   │
│   ├── App.svelte               ← Root component
│   ├── app.css                  ← Global styles & CSS variables
│   └── main.js                  ← Entry point
│
├── public/
│   └── favicon.svg
├── index.html
├── vite.config.js
├── svelte.config.js
└── package.json
```

---

## ✏️ Updating Data

All data lives in `src/data/`. You never need to touch the components.

### Add or update a constructor — `src/data/constructors.js`

```js
{
  rank: 1,
  id: 'honda',          // unique slug — used as key everywhere
  name: 'Honda',
  country: 'JPN',       // ISO code
  wins: 314,            // total premier-class race wins
  champion: true,       // has won Constructor World Championship?
  champs: 27,           // number of constructor titles
  color: '#e30024',     // brand hex color
  segments: [           // active periods [[startYear, endYear], ...]
    [1966, 1972],
    [1979, 2025],        // use CURRENT_YEAR (2025) for still-active
  ],
}
```

### Update win timeline — `src/data/winsTimeline.js`

Add `[year, cumulativeWins]` keypoints. The chart interpolates between them:

```js
honda: [[1966,0],[1970,18], ..., [2025,314]],
```

### Update rider network — `src/data/network.js`

Add riders to `riders[]` and their constructor relationships to `links[]`:

```js
// riders array
{ id: 'r_new', label: 'New Rider', champs: 3 }

// links array — must match constructor id from constructors.js
{ source: 'r_new', target: 'honda' }
{ source: 'r_new', target: 'yamaha' }
```

---

## 🎨 Design System

Cyberpunk Blue aesthetic — CSS variables in `src/app.css`:

| Variable     | Value     | Usage                    |
|--------------|-----------|--------------------------|
| `--cyan`     | `#00d4ff` | Primary accent, borders  |
| `--orange`   | `#ff6b1a` | Secondary accent, now-line |
| `--gold`     | `#ffc107` | Champion highlights      |
| `--panel`    | `#061422` | Card/panel backgrounds   |
| `--bg`       | `#020a12` | Page background          |

Fonts: **Orbitron** (headings/numbers) · **Share Tech Mono** (labels/data)

Icons: [Tabler Icons](https://tabler.io/icons) via CDN SVG masks in nav + inline SVG in components.

---

## 📦 Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| `svelte` | ^4.2 | UI framework |
| `vite` | ^5.0 | Build tool |
| `@sveltejs/vite-plugin-svelte` | ^3.0 | Svelte/Vite integration |
| `d3` | ^7.9 | Charts (line chart, force network) |
| `@tabler/icons` | ^3.0 | Icon set (used via CDN in this project) |
