# Person B interface guide · Teacher and student workflows

This guide defines the approved forest-green workspace for the React web app and the responsive views shared with the future Capacitor client. It accompanies [the product requirements](PRD.md), [architecture](Architect.md), [phase plan](Phases.md), and [contributor rules](Rules.md).

## Visual direction

The administrator works from a compact, paper-white surface. Forest green anchors navigation and a few primary surfaces. Lime marks a selected destination, an active period, or a small progress highlight. Warm neutral surfaces distinguish queues and contextual detail. The heading, the relevant record, and its next action establish the hierarchy. Use consistent edges and typography to make dense work easy to scan.

| Reference | Composition |
| --- | --- |
| Operational cockpit, first image | Forest rail, white command bar, a flexible main area and a warm right panel. Headline totals lead into a time-ordered schedule and a compact ledger. The right panel keeps filters, actionable records, and upcoming dates within reach. |
| Executive overview, second image | The same rail and command bar. A wide top row holds two summary panels and a warm queue summary. The full-width timeline separates the top row from a split ledger and event list. |

The dark frame around the supplied references was their presentation canvas. The ERP uses a light sage backdrop and fills the browser. The spacing, width relationships, and surface colours in the references take priority over the sample data. Only authorised, live records appear as facts.

## Tokens

Set colour roles in [Frontend/src/index.css](Frontend/src/index.css) and consume them through its Tailwind theme. Web and Android-friendly views use the same tokens.

| CSS variable | Value | Role |
| --- | --- | --- |
| --background | #F3F4EF | Application backdrop |
| --card, --popover, --secondary | #FFFFFF | Main surface, overlay and secondary controls |
| --rail | #173D35 | Navigation and the prominent summary panel |
| --rail-foreground | #E5EFE8 | Text and icons on green |
| --rail-active | #35584C | Selected and hovered rail item |
| --primary, --ring | #246B5B | Primary action and focus |
| --primary-hover | #1B5347 | Pressed or hovered primary action |
| --primary-foreground | #FFFFFF | Primary button text |
| --lime | #DCE7AF | Emblem, progress highlight and selected rail text |
| --warm | #F1EFE6 | Contextual area and queue summary |
| --foreground, --card-foreground | #192722 | Main text |
| --muted-foreground | #58645D | Supporting text on light surfaces |
| --muted | #F6F7F3 | Table heads, search surface and grouped rows |
| --border | #E0E4DE | Panels and row dividers |
| --input | #748078 | Input outline |
| --accent / --accent-foreground | #EAF1DE / #193E32 | Selected and current records on light surfaces |
| --success / --success-surface | #226247 / #EAF4ED | Saved, paid and completed |
| --warning / --warning-surface | #74500B / #F6F0DB | Attention and pending |
| --destructive / --error-surface | #A22C34 / #FBECEF | Invalid, failed and destructive |
| --info / --info-surface | #285F75 / #EAF4F6 | Informational messages |
| --disabled / --disabled-surface | #656F68 / #E9ECE7 | Unavailable controls |
| --radius | 0.5rem | Default control radius |
| --shadow-overlay | 0 10px 30px #19272224 | Floating dialogs and menus |

Pair semantic colours with a label or an icon. Use the stronger input outline on editable controls. Keep a visible 2 px focus indicator and test normal text at 4.5:1 or greater.

### Typography and measurements

- Use Source Sans 3 with system sans-serif fallback. It provides compact, readable numerals and labels with the existing locally bundled weights of 400, 600, and 700.
- Main figures use 32/36 px, weight 700, and tabular numerals. Page headings use 26–28/32 px at 700. Panel headings use 16/22 px at 600 or 700.
- Default workspace text is 14/20 px. Tables, navigation and secondary labels use 13/18 or 12/16 px. The rail label uses 11/14 px. Form inputs use 16 px on mobile to keep them readable during entry.
- Use a 4 px spacing unit. Typical gaps are 8 px within controls, 12 px between related panels, and 16–24 px between regions. Workspace margins are 16 px on small screens and 24 px on desktop.
- Controls have 8 px radius, panels have 10 px, and the shell has 14 px. Panels use a border and surface. Reserve elevation for overlays.
- Use 16 px Lucide icons in controls, 18 px in the desktop rail and 20 px for compact mobile navigation. Workspace controls are 32–36 px high on desktop. Allow at least 44 px for common mobile actions. Table rows use a minimum target of 42 px and grow for wrapped content.

## Shell and navigation

[AppShell](Frontend/src/components/layout/AppShell.jsx) wraps authenticated web views and reserves a 68 px rail at desktop and tablet widths. Main content uses the available width. The light frame has 12 px outer padding and 10 px between rail and work surface from 768 px upward. A narrow screen uses a fixed bottom strip, a wrapped command bar and safe-area padding. Each label remains visible. The desktop rail and command bar stay reachable during scrolling. A skip link moves focus to the main content.

The rail shows a school emblem followed by available destinations in task order. Use a single clear selected colour and an accessible current marker. A role may see Overview, People, Academics, Finance, Campus, or Admin where a destination exists. Add Communications when a live communications workflow is available. A route must appear in the user's authorised navigation registry before it can be selected or searched. Server routes continue to enforce role and record scope.

The command bar presents breadcrumbs, global search, the academic session selector, Quick Create, and the account menu. Use slash separators and one current breadcrumb. The overview uses the school name and Overview, while nested views add their module and page labels. Keep the descriptive page heading in the content area. Search matches permitted destinations and relevant records from the existing workspace snapshot. The keyboard shortcut is Ctrl+K or Command+K. Selecting a result opens its context. The account menu shows the person's identity, role and sign-out action. Quick Create lists only actions allowed by current permissions and setup data. A selection in the global session selector applies to the current overview or operational view. The academic session stays identifiable in forms and historical records.

Use [ModuleNavigation](Frontend/src/components/layout/ModuleNavigation.jsx) for secondary section links. At narrow widths allow the row to scroll visibly. Preserve active session, search terms, selected records, and applicable filters during ordinary navigation. Close transient menus and dialogs with Escape, and return focus to the invoking control.

## Layout patterns

### Executive overview

Use a 1.25:1:0.75 desktop summary grid with a dark primary card, light summary, and warm queue. Place the school-day timeline across the full row. Follow it with a 1.4:1 split between the ledger and notices or events. The work surface is white. At tablet widths let the queue occupy a full row when necessary. At phone widths stack the panels in reading order.

The existing administrator overview reserves regions for monthly collections, attendance, pending actions, a timeline, recent collections, notices and events. Finance remains on hold. Keep its unavailable state until verified services exist. The current setup phase supplies the session, class, linked staff and assignment data. Pending actions reflect setup gaps. The ledger, attendance and timetable show a clear availability state until their phase APIs provide records. Use the dated items available from academic sessions to identify upcoming boundaries. Fee or attendance progress graphics require a real numerator and denominator.

### Operational cockpit

Use [WorkspaceColumns](Frontend/src/components/layout/WorkspaceColumns.jsx) for a roughly 2:1 work area and a warm contextual panel. The right side can remain sticky below the command bar on wide screens. Place it after the work area on narrow screens. The operations overview uses it for a filterable action queue and upcoming events. The staff directory uses it for the selected staff record. Reuse the same header, table, button and feedback styles across both compositions.

### Assigned workspaces

| View | Primary interaction | Failure and recovery |
| --- | --- | --- |
| Teacher home | Lead with assigned sections for the selected session, today's periods, pending registers and teaching actions. | Distinguish no assignment, no roster, unavailable service and permission loss. Clear private data when scope changes. |
| Register | Pin class, section, local date, unit and Save. Show admission number beside same-name students. Count marked and eligible students. | Untouched rows stay unmarked. Show unsaved changes, failed saves and pending confirmation separately. A conflict keeps the draft beside the current version. |
| Correction | Display original value, new value and reason. Show actor and time in history. | A stale correction returns to review. Only show Saved after server confirmation. |
| Homework and notices | Select eligible audience, subject, date and due date. Separate draft, publish and review actions. | Preview intended recipients by scope. Keep a draft private when publication fails. Never imply SMS or WhatsApp delivery. |
| Schedule and lessons | Use a period grid and class, room or teacher filter. Identify substitution intervals and linked lesson objectives. | Label room, class or teacher conflicts in text. Keep the draft timetable for repair. |
| Examination | Place exam, session, subject, grading version and review state above the register. Provide a separate absence control. | Distinguish blank, absent and zero. Review and publish are distinct permission-checked operations. |
| Student web | Show only own timetable, history, released work and results, eligible resources, feedback and loans. | Clear stale content after access changes. Unreleased versions must never reach the client. |
| Online attempts | Explain eligibility, server deadline, saved answers and final submission. | Resume only an eligible attempt. Recheck outcome after interruption. Display one final submission. |

**First screen to implement.** Extend [My classes](Frontend/src/features/school-setup/TeacherClassesPage.jsx) with an assigned-section entry to the register. Let the server choose eligible records. Keep the selected date and section when returning from a correction. If the assignment expires, clear the roster and return to an authorised destination.

## Shared components

| Component or styling | Location and use |
| --- | --- |
| AppShell and its navigation | [Frontend/src/components/layout](Frontend/src/components/layout). Pass the allowed navigation items and the selected session. Use WorkspaceColumns for a persistent contextual area. |
| PageHeader | [Frontend/src/components/layout/PageHeader.jsx](Frontend/src/components/layout/PageHeader.jsx). One title, optional record or date context, and a compact action group. |
| Panel, Table and DataState | [Frontend/src/components/ui/workspace.jsx](Frontend/src/components/ui/workspace.jsx). Use for a bordered surface, a semantic table with scoped headers, and a compact loading, empty or error state. |
| Button | [Frontend/src/components/ui/button.jsx](Frontend/src/components/ui/button.jsx). Use default for the main action, outline for secondary actions, ghost for inline tools, and destructive for irreversible changes. Use a visible label for unfamiliar actions. |
| ModalDialog | [Frontend/src/components/ui/ModalDialog.jsx](Frontend/src/components/ui/ModalDialog.jsx). Use for keyboard-accessible search, short confirmation or focused forms. Give it a name, a description when necessary and an explicit initial focus target. |
| Admin overview | [Frontend/src/features/workspace/pages/AdminOverview.jsx](Frontend/src/features/workspace/pages/AdminOverview.jsx). Its two compositions share summaries and the queue. |
| Staff directory | [Frontend/src/features/workspace/pages/StaffDirectory.jsx](Frontend/src/features/workspace/pages/StaffDirectory.jsx). Reuse its filtered table and persistent record preview for future directories. |

Panels use a white surface, a quiet border, a 10 px radius and no resting shadow. A narrow primary accent beside the title establishes hierarchy; descriptions and actions stay aligned in the same header. Page headings use the same surface and accent. KPI tones stay within forest, teal, sage and warm gold; reserve red and orange for semantic warnings, errors and urgent records.

Typical table contents are a caption for assistive technology, stable column headings, text cells for records, and tabular right-aligned numbers for counts and money. Put row actions beside the affected record. Let tables with many columns scroll within their panel. Add pagination when a server supports bounded pages. Keep real filter state when displaying details, retrying, or coming back from a record.

Group form fields by task. Keep labels visible and associate hints and invalid messages with controls. Preserve form values on failure. Use a clear verb on submit. Disable only dependent actions during saving and announce the saved result after the server confirms. Confirm destructive operations in a named dialog, describe the affected record and consequence, and place initial focus on Cancel.

Loading states use a stable region and a live status message. An empty state describes missing records and gives the next available action. An error state preserves valid context and offers retry when possible. An unavailable feature shows the missing capability in text. Disabled controls use their native disabled state and preserve the control's label. Status indicators combine text with colour.

## Role and Android patterns

Teachers use the shared web shell and the first Capacitor package. Use bottom navigation, safe-area padding, stacked content and a reachable save action. Android Back closes the top overlay before leaving a dirty form. Confirm navigation if edits would be lost. Test keyboard, rotation, expiry and a dropped response on a physical device.

Students start on the web. Principal review and publication fit the management shell. Provide the academic review view and coordinate route registration with the shell owner. Management Android, guardian screens and fee collection are outside this assignment.

## Review checklist

- Compare the overview against the executive reference and a contextual workspace against the operational reference.
- Check 1280 px and 1440 px desktop widths, a typical 1024 px laptop or tablet and a 360 px phone. Verify zoom, keyboard navigation, focus return, local table scrolling and touch targets.
- Test a working action, a failed request, a retry, and an empty school. Verify restricted roles can only reach the records and controls their API permissions allow.
- Check counts, dates, financial values and queue sizes against source records. Avoid invented numbers and charts built from placeholders.
- Keep the frame quiet and the content relevant. Avoid glass, gradients, glows, decorative backgrounds, filler badges, overlarge welcome copy, inconsistent cards, and decorative motion.
- Use the shared tokens and components before extending them. Update this guide alongside any approved change to the visual system.
