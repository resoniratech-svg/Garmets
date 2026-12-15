# Garments – Production App: Complete Flow

Everything the app contains: logins, sidebar, every screen, every field, every button, every popup, every rule and message. It is written from the source code in `src/`.

---

## 0. What the app is

- A React web app that works on phones and desktops. It handles **fabric inward → stock → production → unit work → dispatch → size slips**.
- Data is kept **in the browser only** (localStorage). There is no backend or password. Keys:
  - `garments:db:v1`: all data (inwards, productions, styles, counters)
  - `garments:user`: who is logged in
  - `garments-draft:<productionId>:<unit>`: unsaved unit forms (drafts). Data saved under the old key names is moved to these keys once on app start (`src/data/storageMigration.ts`)
- **Two kinds of user:**
  - **Owner**: does everything (inward, stock, productions, styles, checking, sending, slips).
  - **8 Units**: each one only receives work, fills a 7-field form and submits it.

### The 8 units (always in this order)

| # | Unit id | Full name | Short name | Colour |
|---|---|---|---|---|
| 1 | cutting | Cutting Master | Cutting | Orange |
| 2 | stitching | Stitching Unit | Stitching | Blue |
| 3 | printing | Printing Unit | Printing | Purple |
| 4 | embroidery | Embroidery Unit | Embroidery | Pink |
| 5 | washing | Washing Unit | Washing | Cyan |
| 6 | steam | Steam Iron Unit | Steam Iron | Teal |
| 7 | packing | Packing Unit | Packing | Brown |
| 8 | dispatch | Dispatching Unit | Dispatching | Grey (**always present, always last**) |

### Overall business flow (one line)

```
Login (Owner)
  → Inward (fabric bill + lumps/rolls)  → pieces go into Stock
  → Product Master (styles)             → picked during New Production
  → New Production (4 steps: Fabric → Style → BOM → Job Card) → gets P-xxxx + MIxxx
  → Send to a unit  (MIxxx/1)
        → Unit: New tab → Received ✓ → Working tab → fill 7 fields → Submit → Done tab
        → Owner: Check → Confirm ✓  (or Send back with note → unit fixes → Submit again)
  → Send to next unit (MIxxx/2, /3 …) … repeat …
  → Dispatching submits → Owner "Confirm & close ✓" → Production CLOSED (read-only)
  → Size slips: set Brand/MRP/MFD/Net Qty/sizes → Save → Print
```

---

## 1. Login screen (`/` when nobody is logged in)

**Shows:**
- Logo "G" and title **Garments**
- Subtitle: "Production app · Who is using it?"
- **9 user buttons** (each with a coloured dot and a › arrow):
  1. Owner (indigo dot)
  2. Cutting Master
  3. Stitching Unit
  4. Printing Unit
  5. Embroidery Unit
  6. Washing Unit
  7. Steam Iron Unit
  8. Packing Unit
  9. Dispatching Unit

**Buttons / actions:**
| Button | What happens |
|---|---|
| Owner | Logs in as Owner → goes to **/home** |
| Any unit | Logs in as that unit → goes to **/u/new** |
| **Reset demo data** | Clears all saved unit drafts and loads the demo data again. Toast: "Demo data reset ✓" |

Footer text: "Demo login · data is saved in this browser only".

No password. The chosen user is remembered on refresh.

---

## 2. Layout (sidebar, phone header, bottom menu)

### Desktop (wide screen): left sidebar
- Top: **G** logo + "Garments"
- Menu items (active item is indigo):
  - **Owner:** Home · Inward · Stock · Productions · Styles
  - **Unit:** New *(count badge)* · Working *(count badge)* · Done
- Bottom: "Logged in as" + **Owner** text or the unit's coloured tag
- **Log out** button → clears the login and goes back to the Login screen

### Phone
- **Top header:** AG logo + name, the user (Owner / unit short tag), **Log out** icon button
- **Bottom menu bar:** the same items as the sidebar with icons; unit counts show as small yellow badges

### Count badges (units only)
- **New** = productions at this unit with status *sent* (not yet received)
- **Working** = productions at this unit with status *received*
- Done has no count.

### Routes
| Owner | Unit |
|---|---|
| `/home` Home | `/u/new` New |
| `/inward` Inward list | `/u/working` Working |
| `/inward/new` New Inward | `/u/done` Done |
| `/inward/:id` Inward detail | `/u/p/:id` Unit production page |
| `/stock` Stock | any other URL → `/u/new` |
| `/stock/:key` Stock – one fabric | |
| `/styles` Product Master | |
| `/productions` Productions list | |
| `/productions/new` New Production | |
| `/productions/:id` Production detail | |
| `/productions/:id/slips` Size slips (full page, **no sidebar**, printable) | |
| any other URL → `/home` | |

---

# OWNER

## 3. Home (`/home`)

**Header:** "Home" · "Garments · Owner" · button **+ New Production** (→ `/productions/new`)

**3 stat boxes:**
| Box | Counts |
|---|---|
| Running | productions not closed |
| Waiting for my check | running productions whose current unit has **submitted** |
| Ready to send | running productions not at any unit (`current` is empty) |

**Unit chips row:** all 8 units with the number of running productions at each (faded when 0).

**Card: "Waiting for my check (n)"**
- Each row: `P-xxxx · <Unit name> submitted <date>`; second line: `<current MI stage> · Style Name / Style ID · Product`
- Clicking the row text → Production detail
- Button **Check** → opens the **Check popup** (section 9.1)
- Empty: "Nothing to check right now 👍"

**Card: "Ready to send (n)"**
- Each row: `P-xxxx · <last confirmed unit> confirmed` or `Not sent yet`
- Button **Send to a unit** (never sent) or **Send to next unit** → opens the **Send popup** (9.2)
- Empty: "Nothing to send right now"

If there are no running productions: "No productions yet — tap + New Production".
Phone only: a large **+ New Production** button at the bottom.

---

## 4. Inward (fabric bought from suppliers)

### 4.1 Inward list (`/inward`)
**Header:** "Inward" · "Fabric bought from suppliers" · **+ New Inward** (also fixed at the bottom on phones)

**Columns (table on desktop, cards on phone):**
| Column | Shows |
|---|---|
| Inward No | e.g. KNR1519/26-27 |
| Supplier | |
| Date | DD-MM-YYYY |
| Fabric | name + (Kg / Metre) |
| Pieces | "3 lumps · 2 rolls · 45 kg" |
| Check | ✓ Matched / ▲ Extra x / ▼ Short x (pieces total against bill qty) |

Click a row → Inward detail. Empty: "No inwards yet — tap + New Inward".

### 4.2 New Inward (`/inward/new`)
Back link **‹ Inward**. Title "New Inward" · "Fabric bought".

**Card 1: "Bill & transport details": 15 fields**
| # | Field | Type | Required | Notes |
|---|---|---|---|---|
| 1 | Inward No | text | ✔ | Auto: `KNR<next number>/<financial year>` e.g. KNR1520/26-27 (financial year starts in April). Editable |
| 2 | Date | date | | Default today |
| 3 | Supplier | type-or-pick | ✔ | List = suppliers used before |
| 4 | Bill No | text | | |
| 5 | Bill Date | date | | Default today |
| 6 | Fabric Name | type-or-pick | ✔ | List = fabrics used before |
| 7 | Unit | Kg / Metre toggle | | Default Kg; changes all labels to kg or m |
| 8 | Bill Qty (kg/m) | number | ✔ must be > 0 | |
| 9 | Rate (₹ per kg/m) | number | ✔ must be > 0 | Typing it also fills the rate of every piece row you have not changed yourself |
| 10 | Bill Amount (₹) | number | | Auto = Bill Qty × Rate until you type in it yourself |
| 11 | LR No | text | | e.g. LR 44812 |
| 12 | Transport Name | type-or-pick | | List = transports used before |
| 13 | Location | type-or-pick | | List = locations used before |
| 14 | Booking Date | date | | |
| 15 | No. of Bags (parcels) | whole number | | |

**Card 2: "Pieces (n)"**: hint "Enter after Qty adds the next row"
- Each row: **#** · **Type** (Lump / Roll) · **Qty** · **Rate ₹** (placeholder = bill rate) · **×** remove (disabled when only 1 row)
- Pressing **Enter** in Qty moves to the next row, or adds a new row (same type) if it is the last one
- **+ Add piece** button
- Summary strip: `Total X vs Bill Y` · total money · check badge (✓ Matched / ▲ Extra / ▼ Short / "Enter bill qty and pieces")

**Bottom button: Save Inward**
- Checks: Inward No, Supplier, Fabric required; Bill Qty > 0; Rate > 0; at least one piece with qty > 0 ("Add at least one piece with a quantity")
- Only rows with qty > 0 are saved; an empty piece rate uses the bill rate
- On success: toast "Inward KNRxxxx saved ✓ · n pieces added to Stock" → back to Inward list
- The inward counter goes up by 1.

### 4.3 Inward detail (`/inward/:id`)
Title = Inward No; sub = Supplier · Date. Read-only.
- **Card "Bill":** Supplier, Bill No, Bill Date, Fabric, Unit, Bill Qty, Rate, Bill Amount + strip "Entered X vs bill Y" with check badge
- **Card "Transport":** LR No, Transport Name, Location, Booking Date, No. of Bags (parcels)
- **Card "Pieces (n)":** S.No, Type, Qty @ Rate, and a badge:
  - **Available** (green), or
  - **Used in P-xxxx** (grey, click → that production)
- Not found → "Inward not found"

---

## 5. Stock

### 5.1 Stock list (`/stock`)
"Stock" · "Fabric received, used in productions, and remaining".
One row per **fabric + unit** (same name in any case/spacing = same fabric).

| Column | Meaning |
|---|---|
| Fabric | |
| Unit | Kg / Metre |
| Received | total of all pieces from all inwards |
| Used | pieces taken by productions |
| Remaining | pieces still free (green) |
| Lumps | free lumps |
| Rolls | free rolls |
| › | opens the fabric |

Empty: "No fabric in stock · Add an inward to fill the stock."

### 5.2 Stock – one fabric (`/stock/:key`)
Back **‹ Stock**. Title = fabric; sub = received · used · remaining.
- **3 boxes:** Received · Used in productions · Remaining
- **Card "Production history (n)":** Date, Production No, MI ID, Style, Pieces, Consumed, Status. Click → production. Empty: "No production has used this fabric yet."
- **Card "In stock (n pieces)":** Inward No, Supplier, Type, Qty, Rate. Empty: "All of this fabric has been used."

---

## 6. Styles – Product Master (`/styles`)

"Product Master" · "Every style you make – pick from here in New Production"

**Top buttons:** **Paste from sheet** · **+ Add style**

**Filters:**
- Search box: "Search style no, fabric, pattern…" (searches every column; codes match without spaces, e.g. "trn1003" = "TRN 1003")
- Status chips: **All** + each status used (Regular, Close, Suspense, Sport Team …) with counts

**Columns:** Style Name (old) · Style No (new) · Revised · Product · Sleeves · Fabric · Pattern · Status (badge) · Box Mode ("20 pcs") · **✎ Edit**
Sorted by current code (numbers sorted properly). Click a row or ✎ Edit → Style popup.
Status colours: Regular = green, Suspense = amber, Close/Closed/Clouse = grey, others = indigo.

Empty: "No styles yet / No style matches · Add a style, or paste rows from your PRODUCT MASTER sheet."

### 6.1 Add / Edit style popup
Title "Add style" or "Edit style <code>". **9 fields:**
| Field | Type | Notes |
|---|---|---|
| Style Name (old) | text | e.g. TRN 1000 |
| Style No (new) | text | **Required** (or Style Name): "Enter the Style No" |
| Style No (revised) | text | "Only if the code changed again" |
| Product | type-or-pick | Lower, Short, Long Short, Cargo Lower, Cargo Shorts, T-shirt, Shirt + used |
| Sleeves | type-or-pick | Half, Full, N/A + used |
| Fabric | type-or-pick | styles' fabrics + inward fabrics |
| Pattern / Style | type-or-pick | e.g. Chest printing |
| Status | type-or-pick | Regular, Close, Suspense, Sport Team + used |
| Box Mode (pieces per box) | digits only, type-or-pick | 10, 12, 20, 24, 25, 50 + used |

**Current code** used everywhere = Revised → else New → else Old.

When editing: list **"Productions of this style (n)"** (P-no · MI · date · status, click to open) or "Not made yet."

**Buttons:** **Delete** (only if the style is not used in any production; asks "Delete <code> from the Product Master?") · **Cancel** · **Save**
Toasts: "Style added ✓", "Style updated ✓", "Style deleted". A used style cannot be deleted: "This style is used in productions. Set its status to Close instead."

### 6.2 Paste from sheet popup
- Steps: 1) select rows in the PRODUCT MASTER Google Sheet (columns A–H, or A–I with Box Mode) 2) copy and paste.
- Column order: Style Name (old) · Style No (new) · Style No (revised) · Product · Sleeves · Fabric · Pattern · Status · Box Mode (optional)
- Header rows are skipped; ALL-CAPS text is tidied to Title Case (short codes like PC, R/N kept); status spellings fixed (clouse/closed → Close, suspence → Suspense, sport teem → Sport Team).
- A preview table of up to 50 rows is shown.
- **Same Style No + Pattern = update that row**, otherwise add new.
- Buttons: **Cancel** · **Import n rows** → toast "Imported ✓ · x added, y updated"

---

## 7. Productions

### 7.1 Productions list (`/productions`)
"Productions" · **+ New Production** (also at the bottom on phones).
Running ones first, then closed; newest number first.

| Column | Shows |
|---|---|
| Production No | P-0012 |
| Style | Style Name / Style ID + Product |
| MI ID · Stage | MI210 and current stage MI210/2 |
| Created | date |
| Now at | unit tag or — |
| Status | badge (see 7.5) |

Click → Production detail.

### 7.2 New Production (`/productions/new`): 4-step wizard
Title "New Production" · `P-xxxx · step n of 4`. **Step bar:** 1 Fabric · 2 Style · 3 BOM · 4 Job Card (you can click back to earlier steps).
Bottom buttons: **Back** (from step 2) · **Next** (steps 1–3) · **Save Production** (step 4).

#### Step 1: Fabric ("Select lumps / rolls")
- **Kg / Metre** toggle (changing it clears the fabric and ticks)
- **Fabric** choice cards (only fabrics with stock left in that unit): name, "X left", pieces · inwards, and "received · used in n productions". If only one fabric exists it is chosen automatically.
- After choosing: pieces grouped **by inward** (Supplier · Inward No · Inward date) with **Tick all / Untick all**, and each piece: checkbox · S.No · Type · Qty · @ Rate
- Right card **"Selected (n)"**: each piece "Supplier · Type", "qty × rate = cost", **×** to remove; totals strip **Total Qty · Total Cost · Average Rate** (weighted: Σ qty×rate ÷ Σ qty)
- Messages: "No Kg/Metre pieces in stock · Add an inward first.", "Choose a fabric to see its lumps and rolls from all inwards."
- **Next** check: "Tick at least one lump or roll". The style's Fabric is filled with the chosen fabric (unless you already changed it).

#### Step 2: Style ("Style details")
- **Pick from Product Master** dropdown: "— Choose a style (or type below) —"; each option: `code · product · sleeves · fabric · pattern (status if Close/Suspense)`. Running styles come first. Picking fills Style Name, Style ID (current code), Product, Sleeves, Status, Pattern, Box Mode.
- Warnings:
  - "⚠ <code> is marked Close/Suspense in the Product Master. Check before making it again."
  - "⚠ Product Master says fabric X, but you chose Y pieces."
- **10 type-or-pick fields:**
  | Field | Required | Pick list |
  |---|---|---|
  | Style Name | ✔ | used before |
  | Style ID | | used before |
  | Product | | Lower, Short, Long Short, Cargo Lower, Cargo Shorts, T-shirt, Shirt |
  | Gender | | Men, Boys, Men & Boys |
  | Model | | Regular, Slim Fit, Semi Baggy, Mid Length, Knee Length, N/A |
  | Status | | Regular, Close, Suspense, Sport Team, N/A |
  | Sleeves | | Half, Full, N/A |
  | Box Mode (pieces per box) | | 10, 12, 20, 24, 25, 50 (digits only) |
  | Fabric | | inward fabrics |
  | Pattern / Style | | patterns from Product Master |
  Typing Style Name / Style ID by hand removes the link to the Product Master row.
- **Next** check: "Enter the style name"

#### Step 3: BOM ("Bill of Materials")
- Rows: **Item** (Buttons, Thread, Labels, Zip, Elastic, Polybag, Carton + used) · **Qty** · **Unit** (pcs, dozen, gross, cone, m, kg + used; default pcs) · **Amount ₹** · **Remove / ×**
- **+ Add item**; "No items yet. Add buttons, thread, labels…"
- **BOM Total** ₹
- **Next** check: "Every BOM row needs an item name" (rows left fully empty are ignored)

#### Step 4: Job Card
- Card "Job Card · P-xxxx · MIxxx": "Tick the units needed:" checkbox for all 8 units. Default ticked: **Cutting, Stitching, Packing, Dispatching**. Dispatching is locked ("Always · last").
- Card **Summary:** Total Qty · Average Rate · Fabric Cost · BOM Total · **Total Material Cost** (fabric + BOM), plus "Style / ID · Product · n pieces"

#### Save Production
- Checks: at least one piece; style name; pieces still free; all pieces one unit (Kg or Metre) and **one fabric only**.
- Creates **P-xxxx** (4 digits) and **Material Issue ID MIxxx**. Selected pieces become "Used in P-xxxx" and leave Stock.
- **Success screen:** ✓ "Production P-xxxx saved", big **MIxxx**, text "It becomes MIxxx/1 when sent to the first unit, MIxxx/2 for the next unit…", "The selected pieces are now Used in P-xxxx and have left Stock."
- Buttons: **Send to a unit** (opens Send popup automatically; after sending → production detail) · **Open production**

### 7.3 Production detail (`/productions/:id`)
Back **‹ Productions**.

**1. Header card**
- P-no + status badge
- "Production No P-xxxx · Material Issue ID MIxxx · stage MIxxx/n"
- Style Name / Style ID · Product; Created date
- **Main button** (one of):
  - **Check submission** → Check popup (when the unit has submitted)
  - **Send to a unit** / **Send to next unit** → Send popup (when not at any unit)
- **🖨 Size slips (n)** link → slips page
- Info line: "With <Unit> – not received yet / working", or "✓ Closed on <date> · read-only"
- Red box if sent back: "Sent back: <note>"

**2. Materials (n pieces):** Supplier, Inward, Type, Qty, Rate, Cost + strip Total Qty · Average Rate · Fabric Cost

**3. Style details:** Style Name, Style ID, Product, Gender, Model, Box Mode (x pcs / box), Status, Sleeves, Fabric, Pattern

**4. Bill of Materials:** Item, Qty Unit, Amount, BOM Total + **Total Material Cost**

**5. Overall wastage** (badge **So far** / **Final** when closed)
- Fabric issued · Total wastage · Wastage %
- Per unit: name, wastage qty, %
- Only **confirmed** units' "Production Wastage" field is added. Empty: "No wastage recorded by a confirmed unit yet."

**6. Job Card progress**: button **✎ Edit stages** (not when closed)
- For each stage: number, unit tag, status badge, issue no (MIxxx/n), "sent back ×n", dates (Sent · Received · Submitted · Confirmed)
- Current unit highlighted. **Click a confirmed stage** → popup "P-xxxx · <Unit>" with Submitted/Confirmed dates + all 7 fields.

### 7.4 Size slips (`/productions/:id/slips`): full page, printable
Top (not printed): **‹ P-xxxx**, title "Size slips", line `P-no · MI · Style / ID · Product · Fabric`.

**Fields:**
| Field | Default |
|---|---|
| Brand | TORCHBEARER |
| MRP (₹) | empty (e.g. 400) |
| MFD (month) | month the production was created |
| Net Qty | 1N |
| Sizes (one slip each): Size + Pcs + × remove | Sizes from Cutting's **Lay Marking Size** (e.g. "38-40-42-44" → 38, 40, 42, 44) |

Buttons: **Use cutting sizes (…)** · **+ Add size** · **Save** (→ "Saved ✓") · **🖨 Print n slips** (saves, then opens the print dialog; disabled with no sizes).

**Each printed slip (3 per row):** Brand · SIZE · PRODUCT · STYLE NAME · STYLE NO · FABRIC · NET QTY · MFD (e.g. Feb/2026) · "Manufactured & marketed by Garments, D NO:4-5-305&306, ashoknagar main road, karim nagar, telangana-505001 INDIA" · "For customer complaints write to customer care incharge, Addresses same as above" · phones 9613466666 / 8143799999 · www.torchbearersports.in · "MAX RETAIL PRICE (INCLUSIVE OF ALL TAXES) RS 400.00" (blank line if no MRP). Pcs shown under each slip on screen.

### 7.5 Production statuses (badge)
| Status | Colour | When |
|---|---|---|
| Ready to send | amber | not at any unit, not closed |
| At <Unit> – not received | grey | sent, unit hasn't tapped Received |
| At <Unit> – working | indigo | unit received it |
| At <Unit> – working (sent back) | red | owner sent it back with a note |
| Waiting for my check | amber | unit submitted |
| Closed | green | Dispatching confirmed |

**Stage statuses:** Not started (grey) · Sent (indigo) · Received (indigo) · Sent back (red) · Submitted (amber) · Confirmed ✓ (green)

---

## 8. Material Issue (MI) numbering
- Each production gets **MI<number>** on save (demo: MI207–MI209, new ones from MI210).
- Every send adds a stage: first unit **MI210/1**, next **MI210/2**, etc. Shown in lists, unit screens and the Send popup ("Material Issue for this stage: MI210/2").

---

## 9. Owner popups

### 9.1 Check popup ("Check P-xxxx")
- Unit tag · stage MI · "submitted on <date>" · Style / ID · Product
- The unit's **7 fields** (read-only)
- For Dispatching: warning "Confirming Dispatching will close this production. It can't be changed after that."
- Buttons:
  - **Send back** → shows "Note for <Unit>" box (required, "What should they fix?"; error "Write what the unit needs to fix") → buttons **Cancel** · **Send back**. Result: unit goes back to *received/working* with the note, send-back count +1. Toast "Sent back to <Unit>".
  - **Confirm ✓** → stage confirmed, production becomes "Ready to send". Toast "Confirmed ✓".
  - **Confirm & close ✓** (Dispatching) → production **CLOSED**. Toast "P-xxxx – Production CLOSED ✓ · Wastage X (Y%)".

### 9.2 Send popup ("Send to which unit first?" / "Send to next unit")
- `P-no · Style / ID`; "Material Issue for this stage: MIxxx/n"
- Radio list of **stages not sent yet** (in job-card order). Any order is allowed.
- Choosing **Dispatching** while other stages are left shows "⏭ Skips …" and warns "Going straight to Dispatching removes <units> from this job card."
- Link **✎ Add or remove stages** → Edit stages popup
- Buttons: **Later** · **Send** (disabled until a unit is picked). Toast "Sent to <Unit> ✓ · MIxxx/n"

### 9.3 Edit stages popup
- All 8 units as checkboxes. Locked (🔒) ones: Dispatching ("Always the last stage") and stages already sent ("Already sent · MIxxx/n").
- "Tick a stage to add it, untick to remove it. Stages already sent can't be changed."
- Buttons: **Cancel** · **Save stages** → toast "Stages updated ✓"

---

# UNITS (same screens for all 8 units)

## 10. Unit lists

| Tab | Route | Subtitle | Shows | Empty text |
|---|---|---|---|---|
| **New** | `/u/new` | "Work sent to you. Open it, check the materials, then tap Received." | sent to this unit, not received | "No new work right now · New work from the owner will show up here." |
| **Working** | `/u/working` | "Fill the form and Submit when the work is done." | received, not submitted (incl. sent back) | "Nothing in progress" |
| **Done** | `/u/done` | "Work you have submitted." | submitted or confirmed | "Nothing submitted yet" |

**Columns:** Production No · MI No (stage) · Style (+ product, + red "Sent back: note" on Working) · Gender · Model · Sleeves · Fabric · Date (Sent / Submitted) · last column:
- New/Working: **Open** button (or red **Sent back** badge)
- Done: **Waiting for owner** (amber) / **Confirmed ✓** (green) / **Closed** (green)

Click any row → Unit production page. **Units never see money** (no rates, costs or BOM amounts).

## 11. Unit production page (`/u/p/:id`)
Back link to New / Working / Done (depending on status).

- **Header:** P-no · stage MI badge · unit tag · status badge (Waiting for owner / Confirmed ✓ / Closed). Info: Style, Product, Gender, Model, Sleeves, Fabric, Box Mode, Sent on.
- **Red box when sent back:** "Sent back by the owner" + note + "Fix the form below and submit again."
- **Card "Your work"** (only while working) – "Draft saved automatically" – **the 7 fields:**
  | # | Field | Type | Required |
  |---|---|---|---|
  | 1 | Lay Marking Size | text (e.g. S-M-L-XL) | |
  | 2 | Lay Marking AVG | number | |
  | 3 | Lay Marking QTY | number | |
  | 4 | One Piece Production | number | |
  | 5 | Production QTY | number | **✔** ("Production QTY is required") |
  | 6 | Production Consumed Fabric | number | |
  | 7 | Production Wastage | number | (added to Overall wastage when confirmed) |
- **Card "What you submitted"** (after submit): the 7 values, read-only.
- **Card "Materials to check":** "n pieces · x lumps · y rolls · total qty", each piece (Type · qty), and **BOM items** (item + qty, no money).
- **Card "Earlier units":** every other confirmed unit's 7 fields with stage MI and date; or "No earlier unit has finished yet."

**Bottom buttons:**
| Status | Button | Result |
|---|---|---|
| Sent | **Received ✓** | status → received; toast "P-xxxx received ✓" → Working tab |
| Received / sent back | **Submit** | saves the form, clears the draft and the note; toast "P-xxxx submitted ✓ · waiting for owner" → Done tab |
| Submitted / Confirmed / Closed | none | read-only |

If the production is not with this unit: "This production is not with your unit".

---

## 12. Full life of one production (status by status)

| Step | Who | Action | Production status | Stage status |
|---|---|---|---|---|
| 1 | Owner | Save Production | Ready to send | all Not started |
| 2 | Owner | Send to unit (MI/1) | At Unit – not received | Sent |
| 3 | Unit | Received ✓ | At Unit – working | Received |
| 4 | Unit | Submit (7 fields) | Waiting for my check | Submitted |
| 5a | Owner | Send back + note | At Unit – working (sent back) | Sent back → back to step 4 |
| 5b | Owner | Confirm ✓ | Ready to send | Confirmed ✓ |
| 6 | | Repeat 2–5 for each ticked unit (MI/2, MI/3 …) | | |
| 7 | Owner | Send to Dispatching (any left stages are removed) | | |
| 8 | Owner | Confirm & close ✓ | **Closed** (read-only, final wastage) | Confirmed ✓ |

Rules: a production can be at only **one unit at a time**; it cannot be sent while a unit holds it; closed productions cannot be changed.

---

## 13. Shared UI behaviour
- **Type-or-pick fields (Combo):** type anything or tap ▾ to pick; the list narrows as you type; a new value shows "New: <value> — keep typing or pick below".
- **Number fields:** digits and one dot only.
- **Lists:** cards on phone, tables on desktop; click to open.
- **Popups:** bottom sheet on phone, centred box on desktop; close with ×, Esc or clicking outside.
- **Toasts:** green (success) / red (error) at the top for 3 seconds.
- **Check badge:** ✓ Matched (green) / ▲ Extra (amber) / ▼ Short (red).
- **Formats:** dates DD-MM-YYYY; money ₹1,05,350.40 (Indian grouping); qty "45 kg" / "1,423.10 m".
- **Icons:** home, inward, stock, productions, styles, inbox (New), clock (Working), done, logout, back, chevron, down.

---

## 14. Demo data (after "Reset demo data")

**Inwards (5):**
| No | Supplier | Fabric | Unit | Rate | Pieces |
|---|---|---|---|---|---|
| KNR1515 | Tirupathi (VRL Logistics, Tiruppur) | Imported Lycra | kg | ₹100 | Lump 4, Roll 6, Lump 5 |
| KNR1516 | Krishna (Navata, Surat) | Imported Lycra | kg | ₹110 | Roll 5, Lump 4.5 |
| KNR1517 | Vamshi (SRMT, Erode) | Imported Lycra | kg | ₹95 | Lump 3, Roll 7 |
| KNR1518 | Agarwal Trading (VRL, Ludhiana) | Imported Lycra | kg | ₹120 | Roll 8, Lump 6 |
| KNR1519 | Agarwal Trading | DOL-Dobby | m | ₹98 | 24 lumps = 1,423.10 m |

**Productions (3):**
| No | MI | Style | Units | State |
|---|---|---|---|---|
| P-0009 | MI207 | Urban Check / S 290 · Shirt | Cutting, Stitching, Packing, Dispatching | **Closed** (wastage 6 m) |
| P-0010 | MI208 | Rock Star / T 304 · Long Short | Cutting, Stitching, Steam Iron, Packing, Dispatching | Cutting **submitted** → waiting for owner check |
| P-0011 | MI209 | Sprit / T 553 · Cargo Lower | Cutting, Stitching, Printing, Washing, Packing, Dispatching | Cutting & Printing confirmed, Stitching **working** |

**Product Master:** 24 styles (TRN 1000 – TRN 2017 Round Neck T-shirts from the sheet, plus Sprit T 553, Rock Star T 304, Urban Check S 290).

Next numbers: Inward KNR1520, Production P-0012, MI210.

---

## 15. Code map
| Folder / file | What it holds |
|---|---|
| `src/App.tsx` | Routes for owner and units |
| `src/components/Layout.tsx` | Sidebar, phone header, bottom menu |
| `src/components/ui.tsx` | Button, Card, Field, Input, NumInput, Combo, Select, TextArea, Segmented, Badge, UnitTag, PageTitle, ActionBar, EmptyState, Info, DataList, Modal, Toast, useRun, Icon |
| `src/components/OwnerModals.tsx` | Check, Send, Edit stages popups |
| `src/components/ProductionParts.tsx` | Materials table, totals strip, BOM list |
| `src/components/shared.tsx` | Back link, status badge, check badge, 7-field view, style view |
| `src/data/types.ts` | Data shapes |
| `src/data/constants.ts` | Units, users, pick lists, 7 fields, company details |
| `src/data/api.ts` | All actions (add inward, create production, send, receive, submit, confirm, send back, stages, slips, styles) |
| `src/data/derived.ts` | Totals, statuses, stock, wastage, MI numbers |
| `src/data/store.tsx` | Saves to the browser, login/logout, reset, data upgrades |
| `src/data/demo.ts`, `styles.ts` | Demo data and Product Master rows |
| `src/data/drafts.ts` | Unit form drafts |
| `src/data/format.ts` | Number, money, date, financial-year helpers |
| `src/pages/…` | Login, owner pages, unit pages |
