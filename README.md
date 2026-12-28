# UT2004 Control Deck

Project and updates: [PowerShellCrack/UT2004ControlDeck](https://github.com/PowerShellCrack/UT2004ControlDeck)

A localhost-only Node.js dashboard for Windows servers running Unreal Tournament 2004. It shows scheduled-task state and UDP listener status, switches Mod Server profiles, and links to the native UT2004 WebAdmin for players and match stats.

![UT2004 Control Deck](.images/controldeck.png)

## Requirements

- Windows with PowerShell and Windows Task Scheduler
- Node.js 18 or newer (the installer can provide a local runtime automatically)
- A working UT2004 installation with `UCC.exe`
- Existing scheduled tasks for monitoring, or let the installer create the selected tasks
- The included profile scripts in the game's `System` folder if you use profile switching; the installer copies them

The dashboard does not install UT2004, download mods, or configure router forwarding. The separate installer can create Windows scheduled tasks and copy the dashboard and management scripts. The repository does not include game files or mod packages.

The installer can also generate map screenshots from the installed game's embedded `.ut2` images. It downloads and verifies the official UEViewer archive if `umodel.exe` is not already available; an offline ZIP can be selected in the installer. Existing images are kept, and no game screenshots are bundled in the repository.

The root `Install-UT2004ControlDeck.cmd` is the entry point. The web runtime is packaged under `controldeck/`; the wizard copies only the runtime and management scripts to the destination you choose.

## Quick start

1. Clone or download this repository and extract it.
2. Double-click `Install-UT2004ControlDeck.cmd`. It launches PowerShell as administrator and opens the dark, borderless installer without a console window.
The installer can be dragged from any blank area and remembers its last position. Prerequisite and discovery scans run in a background runspace so the window stays responsive.
3. Choose your UT2004 folder and dashboard destination. Detect existing tasks to monitor, then add as many new servers as you want. Nothing is preselected; each new server gets its own task, INI, ports, map, and game type.
4. Review prerequisites and click **INSTALL**. It copies the dashboard and management scripts, creates selected tasks from XML, and can install a verified local Node.js runtime if Node 18+ is missing.
5. Click **OPEN DASHBOARD** when you want to open `http://127.0.0.1:8877`. The installer can start the service silently, but it does not open a browser automatically. The dashboard's **SETUP / RESCAN** tool can discover existing servers, mods, maps, game types, and mutators without editing JSON.

To repair an existing dashboard, choose **REINSTALL / REPAIR DASHBOARD** on the installer welcome screen. It refreshes the dashboard files and local Node runtime while keeping your config and existing tasks. Game management scripts are left untouched unless you explicitly select **Update existing management scripts**.

For a manual run without installing tasks, use `npm start` or `controldeck\Start-Dashboard.bat`.

`config.json` is ignored by Git. Manual overrides are optional; `controldeck\config.example.json` documents them. You can also set `UT2004_SYSTEM_DIR` or `UT2004_CONFIG` as environment variables. `PORT` overrides the dashboard port; the dashboard always binds to `127.0.0.1`.

Discovery never starts or restarts a server, changes firewall rules, or reads passwords into the dashboard. It scans only the selected game folder and Windows scheduled tasks. The installer creates selected tasks; discovery itself does not. Discovered mods with a playable map and game type can be switched when the included Mod Server wrapper and scripts are installed in the game's `System` folder. Mods without identifiable launch settings are shown as discovery-only. The setup screen lets you choose a detected map and game type before saving.

## Customization

- `branding`: browser title, logo text, subtitle, headings, tagline, and footer.
- `servers`: labels, task names, game/query ports, descriptions, and optional WebAdmin URLs.
- `controldeck/profiles.mjs`: curated profile IDs, descriptions, icons, and display names. The dashboard list uses mod names rather than Tricky nicknames; discovered standalone mods are saved by setup and their IDs do not need to be added to this file.
- `controldeck/public/dashboard.css`: colors, layout, and visual effects.
- `controldeck/public/index.html`: page structure and labels.

Changing a dashboard label does not change the actual in-game server name. The Mod Server keeps a stable prefix (`Tricky's Motor Pool` or `UT2004 Mod Server` for generic installs) and adds the selected profile, for example `Tricky's Motor Pool | Crossfire mod`. The included profile script's `labels` map controls the suffixes.

## How server management works

- The dashboard reads Windows Task Scheduler and checks configured UDP listeners.
- Select a server card first. Section 02 shows only mods saved to that server; the bottom deploy button targets the highlighted host. Use **ADD EXISTING MOD** to save a compatible mod to that host, or **NEW CUSTOM MOD** to create a mutator mix for it. Stock-compatible mixes and installed standalone mods can be deployed to Private and installer-created hosts; a server explicitly configured with the FragOps mod keeps its own mutator system.
- Installed standalone mods are inventoried automatically from their mod folders and `UT2K4Mod.ini`/`default.ini` definitions. They can also be saved to Private and installer-created hosts. Deployment creates an isolated per-server mod INI, copies the small System package files, and links to the installed asset directories, so two hosts can run the same mod without sharing ports or settings. FragOps is also available as a mod-client profile on the Mod Server, using `FragOps-mod` to avoid sharing the original INI or ports.
- `ONLINE` means the scheduled task is running and its game port is listening; it does not guarantee a player can connect from the internet.
- Switching a profile calls `Set-UT2004ModProfile.ps1 -Profile <name>`. It writes the selected profile and restarts only the configured Mod Server task.
- Restarting the Mod Server writes a marker that its wrapper consumes before restarting `UCC.exe`.
- The Private Server also supports mutator management. A dedicated FragOps server is status-only because stock mutators are not compatible with its own mutator system; when repurposed as a stock server, Last Patrol supports stock mutators.
- Private and other configured non-mod stock servers have a **GAME / MAP** control. Choose Deathmatch, Team Deathmatch, Capture the Flag, Onslaught, Bombing Run, Double Domination, or Assault, select an installed map, and set the match time (10 minutes by default). **START GAME** opens a confirmation with the selected settings and restarts only that server. On the Private server, the same panel has a **BOTS** checkbox; changing it and starting the game applies both settings with one restart.
- When `Haloscript.u` is installed, the Private Server also offers **Halo Invasion (Flood)** under **GAME / MAP**. It uses stock Deathmatch maps (originals, not Bot Upgrade variants); the default is `DM-Rankin`. The mode is not started automatically and is not offered on other hosts.
- Bot Upgrade maps are installed separately from the originals and marked `-BU` in **GAME / MAP**. Deathmatch/Team Deathmatch, CTF, Double Domination, and Bombing Run have packs; Onslaught and Assault have no published pack. CTF/DOM/BR target vanilla gameplay; Ballistic Pro/Tactical double-jump behavior can still cause bot path issues.
- **GAME / MAP** shows a preview when an image is available. Use [MapIQ](https://hitscan.pro/ut2004mapiq.html) to import an OBJ export from UnrealEd, choose **Simple View** (top-down), and export a PNG. Select the exact installed map in Control Deck and click **IMPORT MAP IMAGE**. PNGs are stored under `controldeck/public/images/maps/` (live install: `Dashboard/public/images/maps/`); for bulk import, name files exactly after maps, for example `DM-Rankin.png` or `DM-Rankin-BU.png`. MapIQ does not read `.ut2` directly or provide thumbnails for every stock map.
- For built-in stock screenshots, use `controldeck\scripts\Export-UT2004MapImages.ps1 -GameRoot D:\UnrealTournament2004 -UEViewer C:\Tools\umodel.exe`. It reads embedded screenshots from installed `.ut2` maps, falls back to bundled `MapThumbnails` entries when explicitly mapped, converts them to PNG, and skips existing images unless `-Force` is supplied. `-Maps DM-Rankin,CTF-Face3` limits the export. UEViewer is optional and is not bundled in the repository.
- The current setup uses Last Patrol as a public stock arena. The Mod Server and dedicated standalone hosts are excluded from stock game selection.
- Use **ADD BOTS** before deploying a supported Mod profile. It fills the match to six total players and adds `(with bots)` to the in-game server name. Server cards show bot status only. Private bot changes are under **GAME / MAP**; FragOps and supported active Mod profiles have a bot control under **MANAGE**. Each standalone bot change uses a confirmation and restarts only that server.
- The dashboard does not create scheduled tasks, install mods, or configure router forwarding. The separate installer can create selected scheduled tasks.

## Profile setup

The included profile script is an example built around these profiles: `Stock`, `Chaos`, `UC2`, `Ballistic`, `RPG`, `Matrix`, `Jailbreak`, `Carball`, `Deathball`, `FragOps`, `AlienSwarm`, `KillingFloor`, `ChaosStandalone`, `SpecialUnit`, `TOCrossfire`, and `UETF`.

Use your own `UT2004-Mod.ini` as the base. The script generates per-profile INIs and only registers that profile's packages. Install the required mods and maps separately; the dashboard does not download or distribute them. For standalone mods, use their documented folder names and launch flags. `Chaos` is the default stock-client profile; `ChaosStandalone`, `Deathball`, `AlienSwarm`, `KillingFloor`, `SpecialUnit`, `TOCrossfire`, and `UETF` require the corresponding mod client.

- `SpecialUnit`: install the `SpecialUnit` folder and launch with `-mod=SpecialUnit`. The default is the co-op map `SU-Asgard[Medium]`.
- `RPG`: **UT2004 RPG** v2.2 is a stock-client mutator, not a standalone mod. Install `UT2004RPG.u` and its localization files in `System`, `UTRPGTextures.utx`/`UTRPGTextures2.utx` in `Textures`, and `UTRPGStatics.usx`/`UTRPGStatics2.usx` in `StaticMeshes`. The profile uses `DM-Rankin` and `UT2004RPG.MutUT2004RPG`; these packages are registered for client auto-download. Player progression is saved to `UT2004RPG.ini`; do not delete it when switching modes. CTF, Double Domination and Bombing Run do not award objective XP. Test separately from standalone mods and weapon-replacement mixes.
- `Matrix`: **Monkey Matrix Moves** v1.30 is a stock-client mutator, not a standalone mod. Install `Matrix2004_v130.u` and its `.ucl`/`.int` in `System`, plus `MonkeyMatrixInterface.utx` and `matrixrings.utx` in `Textures`. The profile uses `DM-Rankin` and `Matrix2004_v130.MutMonkeyMatrixMoves`; these packages are registered for client auto-download. Players must bind Bullet Time in UT2004 **Settings > Controls**. It supports standard modes, but its readme excludes Onslaught and Assault. It forces 100% game speed, so do not combine it with Game Speed; its own Matrix weapons can also conflict with other weapon-changing mutators.
- `FragOps`: install the [FragOps client](https://www.moddb.com/mods/fragops/downloads) and launch `UT2004.exe -mod=FragOps`. The Mod Server runs it from an isolated `FragOps-mod` folder, keeping the original install and Last Patrol's stock ports separate. It uses `MIS-Undertake` and its own FOMutator system.
- `TOCrossfire`: install the full [1.95a client](https://www.moddb.com/mods/tocrossfire/downloads/tocrossfire-195a-released), then the [1.95b patch](https://www.moddb.com/mods/tocrossfire/downloads/tocrossfire-195b), into `TOCrossfire`. Launch `UT2004.exe -mod=TOCrossfire`; if the mod menu opens without joining, enter `open <server-IP>:7779` in the Crossfire console. The default is `OBJ-Anvil.to2`, with six minimum players including bots.
- TO: Crossfire uses its own master/query system. The stock server browser can retain a stale previous profile name; refresh it or join the Mod Server directly on UDP `7779`. The dashboard's selected profile shows shareable client links and launch/connect commands for standalone mods when known. The dashboard installer does not install client mods.
- `UETF`: install `UETFComplete` and launch with `-mod=UETFComplete`. The default is `UETF-HighOrbit`.

If you do not want profile switching, leave `profileScript` unset and use the dashboard for monitoring only. The dashboard still shows configured profiles, but switching will report a missing script.

## Mutators and presets

Click **Manage** under a server to see its installed mutator catalog, search it, and select curated presets. The catalog is read from the game's `.ucl` files. The dashboard warns about known weapon and gore replacement conflicts.

Ballistic Realism is listed as **Ballistic Weapons: Realism Style**. Choose only one Ballistic style at a time; do not combine it with another weapon replacement such as UC2 or Elite Weapons. Mutator changes restart only the selected server.

Chaos weapon replacements are listed as **Chaos Weapons (ChaosUT2: Evolution)** when ChaosUT2 is installed. Do not combine them with InstaGib or Zoom InstaGib; those replace the normal weapon set. UC2 is a separate weapon pack.

**All Weapons InstaGib** is different: it makes every weapon one-shot while keeping the weapon set, so it can be combined with Chaos Weapons. **Life After Death** spawns attacking zombies from gibbed corpses; **Life After Death - Zombie Fest** spawns them at player starts. Choose one Life After Death variant at a time.

**True Random Map** rotates through installed maps for the current game type instead of using the in-game map list. **Full Ammo** keeps ammo maxed out; it can be combined with **All Weapons InstaGib** and Chaos Weapons.

The UT2 Human-like Bots download is an external Java bot, not a stock bot toggle. In Control Deck, open **EXTERNAL BOTS / UT2 HUMAN-LIKE** below Saved Mods. Click **START SERVER**, wait for **READY**, then click **START BOT**. Stop the bot before stopping its dedicated server. The controls detect manually launched copies too; they do not change or restart your existing servers. The separate server uses UDP 7783/7784 and GameBots TCP 3000/3001/3002, and the Java bot connects locally. Its output is appended to `UT2-Botprize2012\gamebots-bot.log` when launched from Control Deck. The local launchers are `UT2-Botprize2012\Start-GameBotsServer.cmd` and `UT2-Botprize2012\Start-UT2HumanBot.cmd`; the bundled Java 8 is used when available. Marcus Fenix and Dominic Santiago are COG player characters in the game client, not bots or mutators.

Mayhem has two presets: **Mayhem Zoom InstaGib** for one-shot scoped combat, and **Mayhem Chaos Weapons** for the full Chaos weapon set, including its sniper. Both include low gravity, QuadJump, gore, fast firing, regeneration and Vampire; use separate profiles because standard InstaGib replaces normal weapons.

- The catalog defaults to **By type**, with headers such as Weapons, Gore & corpses, Movement, and Vehicles. Use **List** for a flat alphabetical view, or filter by type. Conflicting choices are disabled while another mutator in that conflict group is selected.
- Choose **CREATE CUSTOM MOD** in the Saved Mods section. The wizard asks for a name, then lets you select mutators or a preset, review them, and choose **SAVE ONLY** or **SAVE & START**. Saving does not restart anything; use **START SELECTED MOD** later to start it. **ADD AVAILABLE MOD** only adds an existing mod to that server's list. **APPLY & RESTART SERVER** changes the running mutators without renaming the saved mod; **SAVE COPY AS CUSTOM MOD** opens the wizard with those selections. Custom profiles persist in `UT2004-CustomProfiles.json`; per-server assignments and active stock profiles persist in `UT2004-ServerProfiles.json`.
- **REMOVE FROM SERVER** removes an inactive mod from the selected server's Saved Mods list after confirmation. It does not uninstall files, delete a global custom definition, or restart the server; add it again with **ADD AVAILABLE MOD**. Running mods and fixed dedicated mods cannot be removed.
- **RENAME MOD** changes a custom mod's name everywhere it is saved without changing its mutators or ID. The dashboard shows `Server | Mod name mod` for an active saved mod; if it is running, choose the restart checkbox to update its in-game name immediately.
- Saved mods are split into **Stock client / auto-download** and **Mod client required**. Alien Swarm can connect with a stock client and auto-download; a separate install is optional. Killing Floor 2.53 has a direct ModDB download and uses `Launch Killing Floor.bat` from `KFMod253`. Crossfire requires the full 1.95a client plus 1.95b patch; its bundled batch files are for servers, not the client.
- Deathball requires the UT2004 24w client: [Windows installer](https://www.moddb.com/mods/deathball1/downloads/deathball-24w-exe) or [ZIP](https://www.moddb.com/mods/deathball1/downloads/deathball-24w-zip). Run `Play Deathball.cmd` from the `Deathball` folder; `UT2004.exe -mod=deathball` also works. The separate ModDB page for Deathball 2003 is not the UT2004 release.
- Private: supports stock mutators and installed weapon/gore packages.
- Mod: custom mutators are available for `Chaos`, `UC2`, and `Ballistic`; standalone profiles keep their own rules.
- Installer-created stock servers also support the mutator catalog and presets. Their selections are stored per server and applied to that server's own INI and task.
- Selecting a Mod profile previews its default mutators in **Manage** and highlights any exact preset match. Applying changes is disabled until that profile is active, so previewing does not restart the currently running mode.
- FragOps: its own `FOMutator` system is separate, so stock mutators are not offered.
- Applying a selection restarts only that server. The private server and each Mod profile retain their own override.
- The **Stock Deathmatch** preset clears the override to an empty mutator list. Other presets include Firepit Chaos, Chaos Garage, Moon Jump, Last Patrol Mayhem, Elite & Gore, Ballistic Pro, UT2004 RPG, and Monkey Matrix Moves. Last Patrol Mayhem combines Low Gravity, QuadJump, BigHead and Vampire without third-party weapon replacements.
- Stock Deathmatch restores normal game speed. Firepit Chaos keeps 1.15x speed; other presets do not silently retain it.

## Players and stats

UT2004's native WebAdmin provides the authoritative current-player list and match information. The dashboard adds a **WEB ADMIN / PLAYERS & STATS** link and a **Players & Stats** tab under each configured server.

- Current setup: the Private Server's WebAdmin is enabled on `http://127.0.0.1:8080/ServerAdmin/`.
- The Mod Server uses port `8081`; FragOps uses `8082`. These are separate from Private WebAdmin on `8080`.
- Each server card shows its WebAdmin TCP port alongside the game and server-browser query UDP ports.
- WebAdmin requires its own admin login. The dashboard asks for credentials in memory only and forwards them to the configured local WebAdmin; it does not save them to disk.
- The included scripts reuse the private INI's `AdminPassword` for Mod and FragOps when it is configured. Set a strong private admin password first; do not use the game password for WebAdmin. The generated Mod profiles all share port `8081` because only one runs at a time.
- WebAdmin includes current players, score, ping, and game status; it is not a historical leaderboard.
- Useful WebAdmin routes include `/ServerAdmin/current_players`, `/ServerAdmin/current_game`, and `/ServerAdmin/current_bots`. The portal's own navigation is the safest way to find them if your skin differs.
- To enable WebAdmin on another server, configure `[UWeb.WebServer]` in that server's INI with `bEnabled=True` and a unique `ListenPort`, then restart that server. Keep it local or behind a firewall; do not expose it publicly without TLS and access controls.

The dashboard displays player name, ping, score, kills, deaths, suicides, sprees, and multi-kills when WebAdmin returns them. The native UT2004 UDP query endpoint did not respond reliably on the tested installation, so it is not presented as a source of player stats.

## Windows scheduled tasks and installer

Use `Install-UT2004ControlDeck.cmd` to detect existing tasks and generate/register task XML for any new servers you add. Existing tasks can be monitored without modification. New tasks use the copied `Start-UT2004ManagedServer.ps1` template with `-ServerId <id>`; each definition is stored in `UT2004-ControlDeck-Servers.json` in the game `System` folder. The installer backs up replaced task XML and management scripts. It does not change router forwarding or firewall rules.

- New servers: choose any task name, map, game type, optional standalone mod, and unique game/query/WebAdmin ports. The wizard suggests the next free ports.
- Stock defaults: `DM-Rankin` with `XGame.xDeathMatch`; third-party mods are optional.
- FragOps: enter `FragOps` as the mod, `MIS-Undertake` as the map, and `FragOps.FragOpsMission` as the game type; the mod must already be installed.
- Dashboard: optional `UT2004 Control Deck` task at logon.
- WebAdmin: optional local TCP port per server; provide a password or reuse an existing private admin password. The installer never stores it in dashboard config.
- Node.js: uses an existing 18+ runtime or downloads the official Node.js 22.15.0 Windows x64 archive and verifies its SHA-256 against the official checksum. An offline ZIP can be selected in the wizard.
- Account: current-user logon is the default. Startup-before-logon requires password mode; the password is passed only to Windows Task Scheduler, not saved in config or logs.

Manual task creation remains possible with the included `controldeck/scripts/Start-UT2004*.ps1` wrappers:

- Program: `powershell.exe`
- Arguments: `-NoProfile -ExecutionPolicy Bypass -File "D:\Games\UT2004\System\Start-UT2004ModServer.ps1"`
- Start in: `D:\Games\UT2004\System`
- Run whether user is logged on or not, with an account that can read/write the game files and start `UCC.exe`.

Create separate tasks for each server and give each server a distinct game/query port pair. The included examples use `7777/7778`, `7779/7780`, and `7781/7782`.

## Development

```powershell
npm test
npm start
```

No npm dependencies are required. Tests use Node's built-in test runner and mock PowerShell; they do not restart your servers.

## Publishing

Do not commit `config.json`, game INIs, logs, passwords, `.upl` player files, or third-party game/mod packages. Add a license of your choice before publishing. The dashboard does not include Unreal Tournament 2004 or any third-party mods.
