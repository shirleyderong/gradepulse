# GradePulse: A Web-Based Student Academic Performance Tracking and Early-Warning System

GradePulse brings scattered quiz, laboratory, project, and examination scores into one unified platform, computes running subject standings on the university's **1.00 to 5.00 grading scale** alongside a unit-weighted **Term GPA**, and flags struggling students early through deterministic rule-based alerts.

## Team Details & Roles

| Member | ID | Role | Responsibilities |
| :--- | :--- | :--- | :--- |
| **Kc Jane Abirin** | `2023 - 3771` | Front-End Developer & UI/UX Designer | Wireframes, interface design, front-end pages & components, accessibility checks |
| **Shirley Mae S. Derong** | `2023 - 0866` | Database Designer & QA / Documentation | Relational PostgreSQL schema & sample data, automated/manual testing, project documentation |
| **Manuel John R. Mabalod** | `2023 - 1271` | Project Leader & Back-End Developer | Project coordination, Express REST API & JWT/bcrypt authentication, deployment, MOLÉ submission |
| **Christian A. Abao** | `2023 - 3762` | UI/UX Designer & Documentation | Interface design and project documentation |

---

## Technical Stack

- **Front-End (`client/`):** React 18 (Vite), Tailwind CSS (Maroon, White & Gold academic theme), React Router v6, Chart.js (`react-chartjs-2`), Lucide Icons
- **Back-End (`server/`):** Node.js + Express.js REST API
- **Authentication:** JSON Web Tokens (`jsonwebtoken`) + `bcryptjs` password hashing + role-based route protection (`student`, `instructor`, `admin`)
- **Database (`database/`):** Relational PostgreSQL (Supabase-ready `pg` pool when `DATABASE_URL` is configured, with automatic persistent local PostgreSQL via `@electric-sql/pglite` when `DATABASE_URL` is omitted)

---

## Project Structure

```text
gradepulse/
├── client/                  # React 18 + Vite + Tailwind CSS + Chart.js SPA (Vercel)
│   ├── src/
│   │   ├── components/      # AppLayout, RiskBadge, GradeBadge, GradeTrendChart, etc.
│   │   ├── context/         # AuthContext (JWT session & 5-minute expiry warning guard)
│   │   ├── lib/             # API client & 1.00-5.00 grading scale helpers
│   │   └── pages/           # LoginPage, StudentDashboard, InstructorDashboard, AdminDashboard
│   └── vercel.json          # SPA rewrite rule for Vercel deployment
├── server/                  # Node.js + Express REST API (Render)
│   ├── src/
│   │   ├── db/              # PostgreSQL pool / PGlite adapter & sample academic seeder
│   │   ├── middleware/      # JWT authentication & role-based authorization
│   │   ├── routes/          # authRoutes, studentRoutes, instructorRoutes, adminRoutes
│   │   └── services/        # Standing calculator, risk rules engine, Target Grade Planner
│   └── tests/               # Node test runner suite (api.test.js)
├── database/
│   ├── schema.sql           # Complete PostgreSQL DDL (8 relational tables + indexes)
│   └── seed.sql             # Standalone PostgreSQL sample data script for Supabase SQL Editor
├── scripts/dev.mjs          # Runs API (:4000) and Vite Web (:5173) concurrently
├── .env.example             # Environment variable template
└── render.yaml              # Render web service blueprint
```

---

## Quick Start (Local Development)

Requires **Node.js 18+** and **npm**. No external database installation is required for local development.

```bash
# 1. Install dependencies
npm --prefix server install
npm --prefix client install

# 2. Seed sample academic data
npm run seed

# 3. Start both Back-End (:4000) and Front-End (:5173)
npm run dev
```

Open **http://localhost:5173** in your browser.

To build the production bundle and serve everything from a single Express server on port `4000`:

```bash
npm run build
npm start
```

### Sample Accounts (Password: `Password123!`)

| Role | Name | Email | Scenario |
| :--- | :--- | :--- | :--- |
| **Student** | Alex Rivera | `student@gradepulse.edu.ph` | 4 subjects enrolled; `CSC145` at `3.00` (At Risk) & `MAT102` with 1 overdue quiz |
| **Student** | Marco Villanueva | `atrisk@gradepulse.edu.ph` | High-risk trajectory (`5.00` failing & repeated missed submissions) |
| **Instructor / Adviser** | Prof. Elena Reyes | `instructor@gradepulse.edu.ph` | Class summaries, early-warning roster, per-student trends, department advising mode |
| **Instructor** | Prof. Daniel Cruz | `prof.cruz@gradepulse.edu.ph` | Assigned instructor for `CSC145` and `MAT102` |
| **Administrator** | Maria Lourdes Santos | `admin@gradepulse.edu.ph` | Account directory, subjects & terms, enrollments, and system alert audit |
| **Team Student Profiles** | Kc, Shirley, Manuel, Christian | `kc.abirin@`, `shirley.derong@`, `manuel.mabalod@`, `christian.abao@` (`@gradepulse.edu.ph`) | Strong standing profiles across subjects |

---

## Core Functionality & Rules

1. **Grade & Assessment Tracking:** Students record quiz, laboratory, project, and exam scores per subject (and can mark missed submissions or add personal self-tracked items), weighted by each subject's `grading_components`. A score recorded by the instructor in the class gradebook is official and locked: the student sees it marked *Recorded by Instructor* and cannot change it. A subject's grading weights cannot total more than 100%.
2. **Automatic Standing Computation (1.00–5.00 Scale):**
   - `1.00` (96–100%), `1.25` (92–95.99%), `1.50` (88–91.99%), `1.75` (84–87.99%), `2.00` (80–83.99%), `2.25` (75–79.99%), `2.50` (70–74.99%), `2.75` (65–69.99%), `3.00` (60–64.99% Passing), `5.00` (<60% Failing).
   - Unit-weighted **Term GPA** is computed across active subjects in the selected term.
   - *(Note: Cutoffs can be adjusted in `server/src/services/gradeEngine.js` and `client/src/lib/grading.js` to match departmental syllabi.)*
3. **Rule-Based Early-Warning Alerts (`alerts` table):**
   - **High Risk (`high`):** Running percentage `< 60%` (`5.00`), `3+` missed/overdue submissions, or borderline `< 66%` combined with `2` missed submissions.
   - **At Risk (`medium`):** Running percentage `60%–69.99%` (`3.00` or `2.75`), `2` repeated missed submissions, or a `10+` point drop below `75%`.
   - **Watch (`low`):** `1` missed/overdue item, or `> 6` percentage points below the student's saved target grade.
4. **Target Grade Planner:** Analytically solves for the exact average percentage and per-assessment raw scores needed across remaining assessments, paired with an interactive "What-If" score simulator.
5. **Adviser & Instructor Dashboard:** Class standing distribution charts, prioritized early-warning outreach list, per-student chronological grade trend inspector, and editable class gradebook.
6. **WCAG 2.1 Level AA Accessibility:**
   - High-contrast Maroon/White/Gold palette (`>= 4.5:1` body contrast).
   - Risk status always pairs an explicit icon + text label (never colour alone).
   - Every Chart.js visualization includes an `aria-describedby` plain-text summary.
   - `16 px` base body font, `44×44 px` minimum touch targets, visible keyboard focus rings, skip-to-content link, `sessionStorage` score draft preservation, and a **5-minute pre-expiry session warning banner** with one-click session extension.
   - **Takes you to the feature:** buttons such as *See what scores I need*, *Show me*, *View student*, subject and class cards, tabs and *Edit* scroll straight to that feature, move keyboard and screen-reader focus to it, and briefly highlight it (no animation when the device's *reduce motion* setting is on).
   - Tabs follow the standard keyboard pattern (Left/Right arrows, Home/End).
   - Save and error messages appear as a pop-up at the bottom of the screen, so they are seen wherever the user is on the page.
   - Plain-language wording throughout (for example "Current grade", "Your goal", "Scores you need on what is left") for non-technical users, with every feature kept.
   - All pages fit a phone screen without scrolling sideways.

7. **Security Safeguards:** Failed sign-ins are limited to 10 per email per network address every 15 minutes (`LOGIN_MAX_ATTEMPTS`), the server refuses to start in production without `JWT_SECRET`, and unexpected server errors return a plain message without database details.

---

## Automated Tests

```bash
npm test
```

Runs the end-to-end API and grade computation test suite against an isolated in-memory PostgreSQL instance.

---

## Cloud Deployment (Supabase + Render + Vercel)

1. **Database on Supabase:**
   - Create a Supabase PostgreSQL project.
   - Open the **SQL Editor**, paste and run `database/schema.sql`, then run `database/seed.sql`.
   - Copy your PostgreSQL Connection Pooler URI (`DATABASE_URL`).
2. **Back-End on Render:**
   - Create a **Web Service** pointing to the `server` root directory (or use `render.yaml`).
   - Set environment variables: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET`, and `CORS_ORIGIN` (your Vercel domain).
3. **Front-End on Vercel:**
   - Import the GitHub repository into Vercel and set **Root Directory** to `client`.
   - Add environment variable `VITE_API_URL=https://<your-render-service>.onrender.com/api`.
   - Deploy from `main` (while developing features on `dev` and merging via Pull Requests).
