# School ERP design guide

**Planning specification · 5 December 2026 · Web and Capacitor Android**

Design the first release around three people. At morning registration, a teacher needs to know whose attendance is still unmarked. At the fee counter, a cashier needs to distinguish two students with the same name before accepting money. At home, a parent with two children needs to know whose homework they are reading. These tasks set the hierarchy, density and language for the rest of the ERP.

This guide proposes a visual direction for the from-scratch build. Use the companion documents for product scope, delivery order, system boundaries and data access. [PRD.md](PRD.md) · [Phases.md](Phases.md) · [Architect.md](Architect.md) · [Rules.md](Rules.md)

## Visual system

Use a light, paper-like canvas, dark ink, ruled registers and one deep blue action colour. A school crest, if supplied, belongs in the shell and official documents. Leave space around names, amounts and deadlines. Those are the elements users compare most often.

| Semantic token | Proposed value | Usage |
|---|---|---|
| Canvas / surface | #F5F6F8 / #FFFFFF | Page backdrop and working surfaces. Use a single surface for a whole register. |
| Primary / secondary text | #182333 / #4D5C6C | Names, totals and headings / supporting labels and metadata. |
| Divider / control outline | #DCE1E7 / #758291 | Quiet row separators / visible boundaries around editable controls. |
| Action / selected background | #234878 / #EAF0F8 | Primary button with white text, active link, selected navigation. Pair selection with weight or a marker. |
| Success | #226247 on #EAF4ED | Confirmed payment, published work or completed submission. Include a text label. |
| Attention | #80520D on #FFF3DA | Outstanding action, incomplete register or approaching deadline. |
| Error | #A22C34 on #FBECEF | Failed save, invalid field or overdue exception. Place the explanation beside the affected item. |

**Type.** Use locally served Source Sans 3 with system sans-serif fallback. Use body text at 16px, table text and form labels at 14–16px, metadata at 13px, section headings at 20px and page titles at 28–32px. Use 400, 600 and 700 weights. Use tabular numerals in fee ledgers, roll numbers and marks. Right-align quantities and money. Keep names left-aligned. Format rupees with Indian digit grouping and dates unambiguously, such as 4 Dec 2026.

**Spacing and shape.** Use a 4px spacing unit. Start with 24–32px desktop page padding, 16px phone padding, 16–24px between sections and 8px between related controls. Use 6px radii on controls and 10px on panels. Reserve shadows for content floating above the page, such as a menu or dialog. Use a single outline icon family at 18–20px. Pair unfamiliar actions with words.

### Typography scale

| Style | Size / line height | Weight | Example |
|---|---|---|---|
| Page title | 32 / 40px desktop, 28 / 36px phone | 600 | Attendance register |
| Section title | 20 / 28px | 600 | Outstanding invoices |
| Body and editable value | 16 / 24px | 400 | Student name or amount entered |
| Register row | 14 / 20px desktop, 16 / 24px phone | 400 | Class 8B, admission number and student name |
| Field label and button | 14 / 20px | 600 | Amount received, Issue receipt |
| Supporting detail | 13 / 18px | 400 | Last updated, receipt reference |
| Financial total | 24 / 32px | 600 | ₹1,24,500 outstanding |

Implement sizes in rem so text respects the user's settings. Allow long names to wrap on detail pages. Keep an amount and its currency symbol on one line. Use sentence case for headings, buttons and statuses. A report's date range belongs beside its title.

### Theme tokens for the React client

Define the palette once in the shared stylesheet. Use semantic tokens in Tailwind utilities and shadcn/ui components so the web and Capacitor views render the same states.

```css
:root {
  color-scheme: light;
  --background: #f5f6f8;
  --card: #ffffff;
  --foreground: #182333;
  --muted-foreground: #4d5c6c;
  --border: #dce1e7;
  --input: #758291;
  --primary: #234878;
  --primary-foreground: #ffffff;
  --primary-hover: #19385f;
  --accent: #eaf0f8;
  --accent-foreground: #234878;
  --ring: #234878;
  --success: #226247;
  --success-surface: #eaf4ed;
  --warning: #80520d;
  --warning-surface: #fff3da;
  --destructive: #a22c34;
  --error-surface: #fbecef;
  --font-ui: "Source Sans 3", system-ui, sans-serif;
}
```

### Component states

| Component | Default and interaction | School-specific example |
|---|---|---|
| Primary button | Deep blue fill, white label, darker hover. Keep the button width stable while saving. | “Save attendance” becomes “Saving…” while the request is in flight. Confirm only when the API acknowledges the write. |
| Secondary button | White surface, visible outline and dark label. Give keyboard focus a 2px ring with a 2px offset. | “Preview receipt” sits beside the primary collection action. |
| Input | Persistent label, visible control outline and a distinct focus ring. An invalid field gets an error outline and an associated inline message. | “Enter an amount greater than ₹0.” Keep the cashier's entered value visible. |
| Register row | White surface and a thin bottom rule. Use a light blue wash for selection and expose the selected state to assistive technology. | When two students share a name, show both admission numbers before selection. |
| Status label | Plain text for routine states. Add a tinted surface when a state needs attention, and keep the label meaningful without colour. | “Unmarked”, “Payment pending” and “Save failed” each describe a different next action. |

## Navigation across 34 modules

Desktop shell: a roughly 224px sidebar carries school identity and permitted destinations. The header carries the academic session and signed-in identity. On wide screens, place the page title, current scope and primary action above the working surface. Preserve the selected session and relevant filters when a user opens a record and returns. Scope the session picker only to records that depend on an academic year.

| Navigation group | Destinations and placement |
|---|---|
| People | Students, Admission Management and Employees. Staff profiles link to authorised HR and payroll views. |
| Teaching and exams | Daily Homework, Assignments, Time Table, Lesson Planner, Study Center, Study Videos, Online Classes, Examination, Online Exam and Exam Schedule. Attendance is a direct teacher task. |
| Finance | Fees, Manage Expenses and payment reconciliation from Payment Gateway Integration. Gateway setup sits in restricted settings. |
| Campus | Transportation, Library, Hostel Management, Visitor Pass, Stock Section, Documents and Certificate Wizard. |
| Communications | Notices, WhatsApp Sender, SMS Sender, Parents Suggestions and Website CMS. Distinguish public notices from school-only notices at publication. |
| Setup | Masters, Session Management and Admin Section. Role permissions determine the visible destinations. |
| Across the platform | Parents Panel and Teacher Panel are role-specific workspaces. Android Applications use the same records. Centralized System describes shared data and needs no navigation item. |

Expand the active group. Frequent destinations can sit above the grouped list. If module search is implemented, index only destinations the current user can access. Hide future modules from production navigation until their workflows exist.

## Core screens

### Administrator home

Lead with the work queue. At desktop width give approximately two thirds of the content area to pending work and one third to today's school schedule or notices. A queue row has a specific task, class or owner, relevant time and a direct action. Example fixture: “Class 8B · Attendance unsubmitted · Open register.” Place a short summary above it only when the data is available. “4 of 18 registers pending” opens those four registers. An empty queue can simply say “All registers submitted for today.” School-wide trends belong in a report with a period, denominator and access to the underlying data.

### Admissions and student directory

Use a searchable table with name, admission number, class/section and enrolment status. Provide filters for session, class and application state as applicable. Preserve filters and scroll position when returning from a profile. Show identifying details before an enrolment confirmation. After success, offer “Open student profile”. The profile header carries identity and current enrolment. Attendance, academics, fees and documents sit in permission-filtered sections. When viewing a previous year, repeat its label near the history. Two children with the same name must remain distinguishable without opening both profiles.

### Teacher attendance

Display class, section, date and, if the school adopts period attendance, the period. Use a roster ordered by roll number. Each row shows roll, name and clearly labelled options. Start untouched records as “Unmarked”. A deliberate “Mark remaining present” action shows the number affected and preserves existing marks. Keep progress near the save button, such as “31 of 34 marked”. Distinguish unsaved edits, saving, saved and failed. Retain edits on failure, allow retry and warn before switching class with unsaved work. A correction to a submitted register exposes the changed entry and its audit details to authorised staff.

### Fees and receipts

Use three steps in one workspace: find student, select invoice, record collection. Show name, admission number, class and invoice reference above the amount field. Align invoiced, previously paid, collecting now and remaining due in one numeric column. For a ₹5,000 unpaid invoice, entering ₹2,000 should preview ₹3,000 remaining. Label the action “Record ₹2,000 payment”. Display the receipt number only after confirmation. Show a pending gateway payment with its reference and current state. Keep receipts printable with school identity, date, student, allocation, amount, mode and receipt number. Remove application navigation from print.

### Parent and teacher Android

| Surface | First screen | Interaction detail |
|---|---|---|
| Parent | Selected child's name and class, today's attendance, next homework deadline and fee amount due when applicable. | Offer Home, Homework, Fees and Notices as labelled destinations. Attendance history opens from the attendance row. When switching children, clear the previous child's data immediately and load the new scope. First release supports viewing dues and receipts. |
| Teacher | Today's assigned classes in time order with each register's state. | Offer Classes, Homework and Notices. Open a roster or homework composer from a class to prefill its audience. Return to the original class after saving. |

Keep controls reachable above the Android system inset. Give common tap targets at least 44 × 44 CSS pixels. A narrow roster can put controls beneath each student's name. Use stacked invoice line items on phones, preserving both labels and amounts. Keep system Back predictable and preserve drafts when the keyboard opens. The first mobile release covers parents and teachers. Administration stays on the web.

## Patterns for later modules

| Screen family | Design contract |
|---|---|
| Timetables, exam schedules and live classes | Week grid on desktop, day agenda on phones. Show class, teacher, room and time as text. On conflict, identify the two bookings and point to the editable field. |
| Exams, marks and results | Separate draft, reviewed and published states. A marks grid supports keyboard entry, identifies missing marks and distinguishes an absent student from a score of zero. Preview the student-facing result before publication. |
| Homework, assignments, videos and study materials | Group by class and subject. Show due date for work and publication date for material. Make the difference between saving a draft and publishing to a class explicit. |
| Library, stock, hostel and transport | Start at the item, copy, room, route or allocation record. Show availability, current holder or occupant, and recent movement. Confirm a successful issue or allocation after the server accepts it. |
| Payroll, expenses and HR | Use a period selector, approval state and aligned financial totals. Keep sensitive details out of dashboard previews and public exports. |
| Messaging, feedback and website CMS | Place audience and channel beside the final action. Separate queued, sent, delivered and failed states as supported by the provider. Clearly label school-only and public publication. |
| Documents, certificates and visitor passes | Provide an accurate print or file preview, issue details and a legible reference. Give each download or print button a specific label. |

## Components, behaviour and accessibility

- Build shared JSX components with React, Tailwind semantic tokens and shadcn/ui primitives. Start with a page header, scope selector, register table, labelled status, field error, amount summary and save bar. Add a component once a workflow needs it.
- Use a drawer for quick inspection, a full page for multi-step financial or academic work and a dialog for a short decision. A destructive dialog names the record and consequence. Restore keyboard focus to the trigger when the dialog closes.
- Provide persistent labels, visible keyboard focus and an accessible name for icon buttons. Label table headers and form groups semantically. Verify normal text contrast of at least 4.5:1 and visible controls and focus indicators against their surroundings. Use text alongside colour.
- Design loading, first-use empty, zero search results, permission denied, validation failure, service failure and successful completion as separate states. Show “No students match Class 8B” with “Clear filters” for an empty search. Show “Couldn’t load the register” with “Retry” for a network failure. Announce save results to assistive technology without moving focus.
- At 1280px, keep register filters, identity and primary action visible. At tablet widths collapse the sidebar to a labelled menu. At 360px, stack inputs and allow local horizontal scrolling only for genuinely two-dimensional data such as a marks grid. At 200% zoom, primary actions and error messages remain reachable.
- Keep motion brief and functional. Honour reduced-motion preferences. Use inline progress for long uploads. Avoid masking a slow request with a decorative animation.

## No AI slop — mandatory visual review

Do not use any type of AI slop in the product UI. Reject a component when its only purpose is to make the page look busy, futuristic or “premium.” Apply the same standard to manually designed, template-derived and generated screens.

| Reject in review | Expected treatment |
|---|---|
| Gradient mesh hero, glass panels, glowing borders, sparkles, ambient blobs or giant welcome banner | Start with the user's school task, current class, session or queue. |
| A grid of interchangeable pastel KPI cards, each with a random icon or invented percentage | Use a compact register, agenda or exception list. Include a metric when its source, period and purpose are clear. |
| Fake live indicators, invented activity, seeded charts on real accounts or decorative “AI-powered” labels | Show the recorded state and timestamp. Identify synthetic data in demos. |
| Stock student photography, generated faces, emoji mascots or ornamental illustrations in operational screens | Use school-approved identity assets where needed and text initials when a profile photo is absent. |
| Browser mockups inside dashboards, decorative numbering, repeated card headings or excessive pill badges | Use the screen space for names, amounts, deadlines and relevant actions. |
| “Unlock insights”, “Seamless experience”, vague “Manage” buttons and motivational filler | Use task language such as “Review 3 applications”, “Issue receipt” or “Publish homework”. |
| Hover-only actions, flashy page transitions or badges used as the sole explanation of state | Keep controls discoverable by mouse, keyboard and touch. Explain the state beside the affected record. |

## Design acceptance before handoff

1. Show the desktop work queue, the student directory, a partly marked register, a partial payment and both Android role homes using realistic synthetic records.
2. Walk through two students with the same name and one guardian with two children. Confirm identity and scope stay visible through selection, loading and save.
3. Test the attendance register with a long roster, an interrupted save and a correction. No row may silently turn present or appear saved before confirmation.
4. Review the fee receipt at phone width and print size. Match the printed amount and remaining balance to the ledger.
5. Inspect a 360px phone, a tablet and a 1280px desktop. Check keyboard-only navigation, zoom, readable status labels and focus after errors and dialogs.
6. Remove every chart, badge, sentence or illustration that cannot be tied to navigation, a decision, an action or a school record. A finished screen may be quiet.
## Research behind the design

Reviewed in December 2026. Arbor's guide is dated 2026. The other entries are product or template references available during the review. Template publication dates vary.

| Reference | Evidence reviewed | Decision for this ERP |
|---|---|---|
| [Arbor customer product guide, page 3](https://8475353.fs1.hubspotusercontent-na1.net/hubfs/8475353/1.%20Sales%20Enablement%20Hub/Brochures/Arbor%20Customer%20Product%20Guide%20for%20Schools.pdf#page=3) | The MIS dashboard distinguishes tasks, alerts and school notices. Attendance indicators carry school or time context. | Give outstanding work the largest area. Every count names its scope and opens the records behind it. |
| [Our School Software fee screen](https://www.ourschoolsoftware.com/assets/shots/admin-fee-payment.jpg) | Student lookup, identity and balance appear together before the payment action. The screenshot also contains several competing navigation and action regions. | Preserve the lookup sequence. After selection, keep one student identity block and one financial summary visible throughout entry. |
| [Our School Software attendance screen](https://www.ourschoolsoftware.com/assets/shots/admin-attendance.jpg) | Class, section and date sit above the roster. Named attendance options repeat per row and the action to save is visible. | Put context at the top and progress beside the save action. On phones give the roster the full width. |
| [PreSkool dashboard template](https://preskool.dreamstechnologies.com/) | The template offers separate administrator, teacher and parent dashboard layouts and role-specific detail pages. | Reuse one component system while giving each role a different first task and navigation order. |
| [Edusync premium Figma template](https://elements.envato.com/school-management-admin-dashboard-6GXMW5K) | The listing describes a single 1440-pixel dashboard artboard with blue and yellow accents. | Use a broad desktop canvas to establish alignment. Design the smaller, empty, crowded and failed states independently. A single artboard cannot answer those questions. |

Use these references for workflow and composition. Create original layouts, icons from a consistently licensed set, and school-approved branding.


