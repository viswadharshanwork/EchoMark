# EchoMark — Sound-Based Classroom Attendance
[Live Demo](https://echomark-six.vercel.app)

EchoMark is a hackathon web application that lets teachers take classroom attendance using short acoustic chimes powered by **[ggwave](https://github.com/ggerganov/ggwave)** (WebAssembly) and the **Web Audio API**.

Teachers broadcast rotating 6-digit attendance codes directly through laptop or classroom speakers. Students open a mobile-friendly check-in page, grant microphone access once, decode the sound frame **locally on-device**, and appear live in the teacher's attendance dashboard via **Appwrite TablesDB & Realtime**.

---

## Features

### Teacher Dashboard (`/?mode=teacher`)
- EchoMark branding and deep-navy / electric-cyan SaaS interface
- Class name & session creation with configurable rotation interval (15s–60s)
- **Start Session** and **End Session** lifecycle controls
- Real **ggwave** audio broadcast controls:
  - One-click **Broadcast Sound Now**
  - **Auto-Repeat** chime loop (4s / 6s / 10s / 15s)
  - Volume control (10%–90%, undistorted linear scaling)
  - Protocol picker (**Audible Fast** recommended for demos, Audible Normal, Audible Fastest, Ultrasound Fast/Normal)
- Real-time canvas **waveform visualizer** driven by Web Audio `AnalyserNode`
- Automatically **rotating 6-digit session codes** with live countdown bar and 20-second grace window for students mid-decode
- Compact 14-byte acoustic payload format: `EM|<PREFIX>|<CODE>` (e.g., `EM|K7P2|482913`)
- Live searchable attendance roster, present student counter, session duration timer, chime counter
- One-click **CSV Export** (RFC 4180 compliant with spreadsheet formula neutralization)
- Copyable Student Check-In link and Recent Sessions switcher

### Student Interface (`/?mode=student`)
- Mobile-first layout optimized for phones
- Student name and roll number inputs (remembered locally for quick repeat check-ins)
- Clear **microphone permission explanation** (audio is decoded in WebAssembly and never recorded or uploaded)
- HTTPS origin check with actionable banner if opened over insecure HTTP
- Tactile **Start Listening / Stop Listening** button
- Animated sonar listening indicator, live waveform, and microphone level meter
- Real-time decoding status updates
- Instant **Attendance Confirmation** card (and duplicate check-in protection)
- Actionable error messages for permission denial, missing microphone, invalid noise frames, expired codes, ended sessions, or cross-device demo mismatches

### Local Demonstration Mode
If Appwrite credentials are omitted or left as placeholders in `.env`, EchoMark automatically runs in a clearly labeled **Local Demo Mode**:
- Real **ggwave** audio encoding, speaker playback, microphone capture, and WebAssembly decoding still run 100% natively
- Sessions and attendance records persist in `localStorage` and sync across tabs in the same browser using `BroadcastChannel`
- Connect Appwrite (see below) to sync across separate physical devices (laptop &rarr; phones)

---

## Tech Stack

- **React 19** + **TypeScript** + **Vite 6**
- **Tailwind CSS v4**
- **ggwave v0.4.0** (vendored Emscripten/WebAssembly build in `public/vendor/ggwave.js`)
- **Web Audio API** (`AudioContext`, `AudioBufferSourceNode`, `AnalyserNode`, `ScriptProcessorNode`, `getUserMedia`)
- **Appwrite Web SDK (`appwrite`)** — TablesDB & Realtime
- **lucide-react** icons

---

## Project Structure

```text
EchoMark/
├── public/
│   ├── favicon.svg
│   └── vendor/
│       ├── ggwave.js            # Upstream ggwave v0.4.0 JS/WASM bundle
│       └── LICENSE-ggwave.txt   # Upstream MIT License
├── src/
│   ├── components/
│   │   ├── Footer.tsx
│   │   ├── HomeView.tsx
│   │   ├── Logo.tsx
│   │   ├── Navbar.tsx
│   │   ├── StudentView.tsx
│   │   ├── TeacherDashboard.tsx
│   │   └── WaveformVisualizer.tsx
│   ├── lib/
│   │   ├── appwrite.ts          # Appwrite Client, TablesDB & Realtime setup
│   │   ├── ggwaveEngine.ts      # EchoTransmitter & EchoListener classes
│   │   └── storage.ts           # Appwrite TablesDB/Realtime + Local Demo Mode
│   ├── types/
│   │   └── attendance.ts
│   ├── utils/
│   │   └── codes.ts             # Code gen, EM|XXXX|XXXXXX parser, CSV export
│   ├── App.tsx
│   ├── index.css
│   ├── main.tsx
│   └── vite-env.d.ts
├── .env.example
├── index.html
├── package.json
├── THIRD_PARTY_NOTICES.md
├── tsconfig.json
└── vite.config.ts
```

---

## Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables (optional for Local Demo Mode, required for multi-device sync):**
   ```bash
   cp .env.example .env
   ```
   (On Windows PowerShell: `Copy-Item .env.example .env`)

3. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173` in your browser.

4. **Build for production:**
   ```bash
   npm run build
   ```
   Preview the production bundle locally:
   ```bash
   npm run preview
   ```

---

## Appwrite Setup Guide

EchoMark uses **Appwrite TablesDB** and **Appwrite Realtime** (endpoint `https://sgp.cloud.appwrite.io/v1`).

### 1. Create the Database & Tables

In your Appwrite Console under **Databases**, create database ID `echomark` with two tables:

#### Table: `sessions`
| Column | Type | Notes |
| --- | --- | --- |
| `class_name` | String | Required |
| `session_prefix` | String | Required (4-char session code prefix) — recommended: add a **unique** index |
| `current_code` | String | Required (6-digit rotating code) |
| `previous_code` | String | Optional / nullable |
| `code_expires_at` | String / DateTime | Required (ISO-8601 timestamp) |
| `previous_code_expires_at` | String / DateTime | Optional / nullable |
| `rotation_interval_seconds` | Integer | Required |
| `protocol_id` | String | Required (e.g., `AUDIBLE_FAST`) |
| `status` | String | Required (`active` or `ended`) |
| `started_at` | String / DateTime | Required (ISO-8601 timestamp) |
| `ended_at` | String / DateTime | Optional / nullable |

EchoMark automatically maps Appwrite's built-in `$id` to `session.id` and `$createdAt` to `session.created_at`.

#### Table: `attendance_records`
| Column | Type | Notes |
| --- | --- | --- |
| `session_id` | String | Required (indexed for fast filtering) |
| `student_name` | String | Required |
| `roll_number` | String | Required |
| `session_code` | String | Required (6-digit verified code) |
| `decoded_payload` | String | Required (e.g., `EM\|K7P2\|482913`) |
| `protocol_name` | String | Required |
| `marked_at` | String / DateTime | Required (ISO-8601 timestamp) |

EchoMark automatically maps Appwrite's built-in `$id` to `record.id`. For strict database-level duplicate prevention, add a **unique composite index** on `(session_id, roll_number)` — EchoMark also performs a pre-insert duplicate check and handles `409` conflict errors cleanly.

### 2. Configure Table Permissions & Web Platform

1. **Table Permissions** (for open hackathon demos without sign-in):
   - **`sessions`** → Role `Any`: enable **Read**, **Create**, **Update**
   - **`attendance_records`** → Role `Any`: enable **Read**, **Create**
   > **Security Note:** Open `Any` permissions are intended for hackathon demonstrations without login. For production, enable Appwrite Auth and restrict `sessions` Create/Update permissions to authenticated teachers.
2. **Add Web Platform(s)**:
   - Under **Overview → Platforms → Add Platform → Web**, add:
     - `localhost` (for local development)
     - Your deployed HTTPS domain (e.g., `*.vercel.app` or your custom domain)

### 3. Add Environment Variables

Fill in `.env` (and add the same variables to Vercel/Netlify for deployment):

```env
VITE_APPWRITE_ENDPOINT=https://sgp.cloud.appwrite.io/v1
VITE_APPWRITE_PROJECT_ID=YOUR_PROJECT_ID
VITE_APPWRITE_DATABASE_ID=echomark
VITE_APPWRITE_SESSIONS_TABLE_ID=sessions
VITE_APPWRITE_ATTENDANCE_TABLE_ID=attendance_records
```

Restart `npm run dev` (or redeploy). The navbar badge will switch from **Local Demo Mode** to **Appwrite Live**.

---

## Testing With a Laptop and Phone

### Quick Single-Laptop Acoustic Test (Local Demo Mode or Appwrite)
1. Open `http://localhost:5173/?mode=teacher` in Chrome/Edge.
2. Open `http://localhost:5173/?mode=student` in a second tab.
3. Turn your laptop speakers up to ~50% (disable headphones so the mic can hear the speakers).
4. In the **Teacher** tab, click **Start Session & Broadcast** (`Audible Fast`).
5. In the **Student** tab, enter a name & roll number and click **Start Listening**.
6. Once the chime finishes (~1.6s), the student tab confirms attendance and the teacher tab updates live!

### Real Two-Device Test (Laptop &rarr; Phone)
> Mobile browsers **require HTTPS** to grant microphone access (`getUserMedia`). Plain `http://192.168.x.x:5173` will block the microphone on iOS Safari and Android Chrome.

1. Make sure Appwrite env vars are configured so both devices share the same database.
2. Deploy EchoMark over HTTPS (instructions below) or expose your local server via an HTTPS tunnel.
3. On your **laptop**, open `https://<your-url>/?mode=teacher`, create a session, and leave **Auto-Repeat** enabled with **Audible Fast** at ~55–70% speaker volume.
4. On your **phone**, open `https://<your-url>/?mode=student`:
   - Turn off Bluetooth audio/calls that may switch the mic profile.
   - Enter your name and roll number.
   - Tap **Start Listening** and tap **Allow** on the microphone prompt.
   - Hold the phone microphone within 1–3 meters of the laptop speakers.
5. Watch the live confirmation card appear on your phone and the student row appear instantaneously on the laptop dashboard via Appwrite Realtime.

### Troubleshooting Acoustic Decoding
- **Use Audible Fast** (default) for demos; laptop speakers and phone mics reliably pass audible frequencies (1.8–4.5 kHz).
- **Avoid Ultrasound modes** on cheap laptop speakers or in crowded rooms, as many speakers/mics attenuate >16 kHz.
- **Turn up speaker volume** to 55–80% if students sit further away.
- **Keep Auto-Repeat ON** so students who miss the first chime automatically catch the next one.

---

## HTTPS Deployment Instructions (for Mobile Microphone Access)

### Option 1: Vercel (Fastest)
1. Push this repository to GitHub.
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. Framework Preset is auto-detected as **Vite** (`npm run build`, output `dist`).
4. Add environment variables in **Project Settings &rarr; Environment Variables**:
   - `VITE_APPWRITE_ENDPOINT`
   - `VITE_APPWRITE_PROJECT_ID`
   - `VITE_APPWRITE_DATABASE_ID`
   - `VITE_APPWRITE_SESSIONS_TABLE_ID`
   - `VITE_APPWRITE_ATTENDANCE_TABLE_ID`
5. Click **Deploy** and add your Vercel domain as a Web Platform in Appwrite.

### Option 2: Netlify
1. Push this repository to GitHub.
2. Click **Add new site &rarr; Import an existing project** at [app.netlify.com](https://app.netlify.com).
3. Build command: `npm run build` | Publish directory: `dist`.
4. Add all five `VITE_APPWRITE_*` variables under **Site configuration &rarr; Environment variables**.
5. Deploy and add your Netlify domain as a Web Platform in Appwrite.

### Option 3: Temporary Local HTTPS Tunnel (Quick Hackathon Demo)
Run `npm run dev` on your laptop, then in another terminal run:
```bash
npx cloudflared tunnel --url http://localhost:5173
```
Add the generated `trycloudflare.com` hostname to Appwrite Platforms, then open the `https://` URL on both your laptop and phone.

---

## ggwave Attribution & License

EchoMark uses the compiled JavaScript/WebAssembly build of **[ggwave](https://github.com/ggerganov/ggwave)** (`v0.4.0`) for FSK audio modulation/demodulation and Reed-Solomon error correction.

- Upstream repository: https://github.com/ggerganov/ggwave
- Author: Georgi Gerganov
- License: **MIT License** — preserved in [`public/vendor/LICENSE-ggwave.txt`](./public/vendor/LICENSE-ggwave.txt) and [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)

The EchoMark interface, session rotation logic, waveform visualizer, Appwrite backend layer, and CSV exporter are original application code built on top of ggwave.
