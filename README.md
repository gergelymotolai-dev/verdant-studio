# Verdant Studio

Landscape design software in one file: a web page that runs in any browser, or a program for Windows. Neither needs an installation or an internet connection. Lay out a yard or a garden at true scale, plant it from a library of 134 plants, check the design, and export an 11×17 sheet with the plant schedule and the materials.

![The main window with three projects open in tabs. The one on the screen is a finished yard: patio, planting beds, vegetable garden and evergreens around a house, and the plant schedule beside it](docs/verdant-studio.jpg)

Verdant Studio was developed by Gergely Motolai for the AGPS 1024 landscape design lab at Arkansas Tech University, where students design the yard of the fictional Scott family. It designs any other yard as well: client projects, home landscapes, and gardens for teaching, vegetables and pollinators.

## Start it

There are two files, and both hold the same program. Take the one you like better. A tutorial opens on the first start; later you find it under **Help → Tutorial**. Press `?` for the keyboard shortcuts.

### The web page: for every computer

1. Open [`dist/verdant-studio.html`](dist/verdant-studio.html) here on GitHub and press **Download raw file** (the arrow above the file, on the right). The page may say that the file is too big to show, or show its code; both are normal. Don't use *View raw*: it opens the code as text.
2. Double-click the file on your computer. It opens in your web browser.

It is tested in Chrome, and Edge is built on the same engine. Firefox and Safari should work too, but have not been tested. To use another browser than your usual one, right-click the file and choose **Open with**.

### The program for Windows

1. Download [**VerdantStudio.exe**](https://github.com/gergelymotolai-dev/verdant-studio/raw/main/dist/VerdantStudio.exe) (version 1.1.0, 2 MB, for 64-bit Windows 10 and 11).
2. Double-click it. It opens in a window of its own; there is nothing to install.

The file is new and has no paid signature, so you may see a warning first:

- **The browser holds the download back.** Edge: **…** → **Keep** → the small arrow beside *Delete* → **Keep anyway**. Chrome: the file in the list of downloads → **Download suspicious file**. Firefox: the arrow beside the file → **Allow download**.
- **"Windows protected your PC".** Press **More info**, then **Run anyway**.
- **There is no such button, or Windows says that the file was blocked.** Then this computer does not allow programs like this one. Take the web page instead, it does the same. Don't switch off any protection for it.

Good to know:

- The program keeps your designs by itself, on this computer and apart from the ones in your web browser. To bring a design over, **Save** it as a file in the one and **Open** that file in the other. It is the same with two computers and a USB drive: press **Open** first when you come back. If you forget it, **Save** asks before it replaces a version with something in it that your plan does not have. On a shared computer, save your design as a file before you sign out, on a USB drive or a network folder: some of these computers also throw away what is in Documents or Downloads. On your own one, press **Save** now and then for a design that matters, and keep the file somewhere else too, for example on a USB drive.
- You can also drop design files on the window, several at once if you like: each one gets a tab of its own.
- If you get it on a USB drive, copy it to the computer first. Start it with a normal double-click, not as administrator.
- To get a newer version, close the program, delete the old file and download the new one. Your designs stay: they are not in that file. **Help → About this tool** shows which version you have.
- To remove it, close the program and delete the file. The designs are in the folder `%LOCALAPPDATA%\Verdant Studio` (type this into the address bar of File Explorer); delete that too when you don't need them any more.
- Starting it, saving, opening a design again and the PDF have been tried on a real Windows computer, everything else in a simulated Windows only. If something does not work on yours, use the web page.

## What it does

**Several projects at the same time**

- Every open design has its own tab above the plan. **New** and **Open** add a tab, and a click on a tab brings that project back as you left it: the same part of the plan, the same selection, its own undo steps.
- Closing a tab deletes nothing: the design stays under **File → My designs**. When you start the program again, the same tabs are there.
- With many tabs open, the number at the right end shows a list of all of them. A right-click on a tab closes it, or all the others.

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

## For professionals

The class project, the Scott Residence lab, is turned on when you get the program. If you don't need it, turn it off: **File → Settings**, then clear the box **Scott Residence lab**. From then on the program starts with an empty project of your own, and the class is left out of New, Export and Help. Your designs stay as they are, and the same box turns the lab on again.

The last two steps of the tutorial show the tabs and this setting. The setting is kept on your computer, for the web page and for the Windows program separately.

## For a class

- **USB drive or computer:** copy `verdant-studio.html` anywhere and double-click it. If you hand out `VerdantStudio.exe`, put the web page beside it: some computers don't start programs that Windows does not know.
- **Blackboard:** upload `verdant-studio.html` as a course file. Tell students to download it and open it from their computer. If they open it inside Blackboard instead, it still runs, but Blackboard may block the Save and Export downloads; the program then explains this and offers another way.
- Work is saved automatically, on that computer only. On a shared or lab computer, students should use **Save** to keep a design file (`.json`), for example on their USB drive, and **Open** to continue later. The program opens with the designs that were open there last, so begin with **New** there, or you change the design of the person before you. Then type your own name, section and date at the top: a new design keeps the last ones. The tabs of the person before you can be closed; those designs stay under **File → My designs**.
- The Scott Residence lab is one of the three choices under **New**. If it is missing there, somebody has turned it off on that computer: **File → Settings** turns it on again. Starter layouts and the before and after view are not offered there, because that plan is the students' own work. The lab's handout is course material and not part of this repository.

## Working on the program

| Folder | What is in it |
|---|---|
| `dist/` | The finished program: the web page (1.6 MB) and the Windows program (2 MB) |
| `src/` | The source: plain JavaScript and inline SVG, no framework |
| `data/` | The base plan of the lab |
| `windows/` | The source of the Windows program: a window around the finished page, in C++, and its tests |
| `scripts/` | The build scripts and the tests |
| `docs/` | The pictures on this page |
| `video/` | The scripts that make a six-minute tutorial film with the real program (see [`video/README.md`](video/README.md)); the film itself is not in this repository |

`CLAUDE.md` holds the technical notes: how the drawing works, what each part does, and the decisions behind it.

The web page needs only Python 3 to build:

```bash
python3 scripts/build.py
```

The Windows program is made from the finished page, so build it after every change of the page. This works on Linux with the mingw-w64 compiler (on Debian and Ubuntu: `apt-get install g++-mingw-w64-x86-64-win32`), and fetches one file of Microsoft's the first time:

```bash
python3 scripts/build_exe.py
```

The tests drive the finished program in a real browser. They need Python 3 and Node.js with Playwright and its Chromium:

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

`node windows/test/run.js` tests the Windows program itself, on Linux: it runs the `.exe` under Wine. The first lines of that file say what it needs.

## Parts by others

The program contains [jsPDF](https://github.com/parallax/jsPDF) 2.5.1 (MIT license) and the fonts [Oswald](https://github.com/googlefonts/OswaldFont) and [Source Sans 3](https://github.com/adobe-fonts/source-sans) (SIL Open Font License 1.1). Their license texts are in `src/vendor/`, and inside the finished file as well.

The Windows program shows the page with Microsoft Edge WebView2, a part of Windows that is not included. It was built with the description of that part from Microsoft's SDK and with GCC and MinGW-w64, and has small pieces of these inside. Their licenses are in `windows/licenses.txt` and in the program under **Help → About this tool**.
