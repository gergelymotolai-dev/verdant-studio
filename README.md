# Verdant Studio

Landscape design software in one file. It runs in the web browser, needs no installation and no internet connection. Lay out a yard or a garden at true scale, plant it from a library of 134 plants, check the design, and export an 11×17 sheet with the plant schedule and the materials.

![The main window with a finished yard: patio, planting beds, vegetable garden and evergreens around a house, and the plant schedule beside it](docs/verdant-studio.jpg)

Verdant Studio was developed by Gergely Motolai for the AGPS 1024 landscape design lab at Arkansas Tech University, where students design the yard of the fictional Scott family. It designs any other yard as well: client projects, home landscapes, and gardens for teaching, vegetables and pollinators.

## Start it

1. Open [`dist/verdant-studio.html`](dist/verdant-studio.html) here on GitHub and press **Download raw file** (the arrow above the file, on the right). The page may say that the file is too big to show, or show its code; both are normal. Don't use *View raw*: it opens the code as text.
2. Double-click the file on your computer. It opens in your web browser.

A tutorial opens on the first start. Later you find it under **Help → Tutorial**. Press `?` for the keyboard shortcuts.

It is tested in Chrome, and Edge is built on the same engine. Firefox and Safari should work too, but have not been tested. To use another browser than your usual one, right-click the file and choose **Open with**.

## What it does

**Any yard**

- **Professional project** (New → Professional project): choose the shape and size of the lot (rectangle, corner lot, wedge, cul-de-sac, L-shaped, flag lot, angled sides, or drawn by hand), the shape of the house, its roof and garage, the driveway, front walk and fence. A preview shows the plan as you choose.
- **My own yard or garden**: say what the site is for, enter the lot size, street side and north direction, and trace a map screenshot or a survey if you have one.
- **Starter layouts**: front yard, patio garden, kitchen garden, pollinator garden and privacy planting, fitted to the yard, with classic, native or easy-care plants. Everything in them can be changed afterwards.
- **Before and after**: the yard as it is today and the new design, with a line to drag between them or side by side; saved as a picture, a PDF or a page of the client's proposal.

![Eight yards made with the project setup and the starter layouts: rectangle lot, fenced back yard, small lot, corner lot, cul-de-sac, half an acre, street at the top, turned house](docs/eight-yards.jpg)

![Before and after, side by side: the house with its plain lawn, and the finished design](docs/before-and-after.jpg)

**Planting and building**

- A plant library for central Arkansas: trees, shrubs, perennials, grasses, 43 vegetables, herbs and fruits, and 43 pollinator plants, with mature size, light and hardiness. You can add your own plants.
- Freeform beds, lawns, paving, walks, walls, fences and gates, decks, steps, sheds, pools, ponds and streams, furniture and string lights.
- Ready-planted vegetable beds and row-crop plots, a giant pumpkin patch, grape, muscadine and blackberry trellises, pollinator and monarch beds, bee hives, a hoop house, and teaching pieces such as an outdoor classroom, signs and numbered tour stations.
- Copy, align, snap, group, layers, and an undo history with named steps.

**Checking and presenting**

- **Design check**: trees too close to a building, things outside the property line, wishes of the client that are still open. In the Scott Residence lab it also finds trees that reach the power lines.
- **Plant schedule and material takeoff** that count by themselves, with harvest estimates for crops and a bloom calendar for pollinator plants.
- **Cost estimate** with prices you can overtype, labor, tax and design fee; saved as a client **proposal PDF** or a spreadsheet (CSV).
- **Seasons and growth**, a **sun and shade study** with real shadows (for the latitude of central Arkansas), **irrigation** with a flow check, **low-voltage lighting** with a load check and a night view, dimensions and callout notes. Help → Professional tools lists where each one is.
- Three plan styles: rendered, color line, and black and white.
- **Export** as an 11×17 PDF at a true scale, as a picture, or as a design file to open again.

## For a class

- **USB drive or computer:** copy `verdant-studio.html` anywhere and double-click it.
- **Blackboard:** upload the same file as a course file. Tell students to download it and open it from their computer. If they open it inside Blackboard instead, it still runs, but Blackboard may block the Save and Export downloads; the program then explains this and offers another way.
- Work is saved automatically, in the browser on that computer only. On a shared or lab computer, students should use **Save** to keep a design file (`.json`), for example on their USB drive, and **Open** to continue later. The program opens with the last design made in that browser, so begin with **New** there, or you change the design of the person before you. Then type your own name, section and date at the top: a new design keeps the last ones.
- The Scott Residence lab is one of the three choices under **New**. Starter layouts and the before and after view are not offered there, because that plan is the students' own work. The lab's handout is course material and not part of this repository.

## Working on the program

| Folder | What is in it |
|---|---|
| `dist/` | The finished program, one HTML file of about 1.6 MB |
| `src/` | The source: plain JavaScript and inline SVG, no framework |
| `data/` | The base plan of the lab |
| `scripts/` | The build script and the tests |
| `docs/` | The pictures on this page |
| `video/` | The scripts that make a six-minute tutorial film with the real program (see [`video/README.md`](video/README.md)); the film itself is not in this repository |

`CLAUDE.md` holds the technical notes: how the drawing works, what each part does, and the decisions behind it.

The build needs only Python 3:

```bash
python3 scripts/build.py
```

The tests drive the finished program in a real browser. They need Node.js with Playwright and its Chromium:

```bash
npm install --no-save playwright
```

```bash
npx playwright install chromium
```

```bash
printf '%s\n' scripts/e2e_*.js | xargs -P 4 -I{} node {}
```

Each test also runs by itself, for example `node scripts/e2e_test.js`. On Windows, type `python` instead of `python3`, and use Git Bash for the last command.

## Parts by others

The program contains [jsPDF](https://github.com/parallax/jsPDF) 2.5.1 (MIT license) and the fonts [Oswald](https://github.com/googlefonts/OswaldFont) and [Source Sans 3](https://github.com/adobe-fonts/source-sans) (SIL Open Font License 1.1). Their license texts are in `src/vendor/`, and inside the finished file as well.
