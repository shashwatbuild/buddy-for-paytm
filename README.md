<div align="center">

<img src="frontend/public/brand/icon-192.png" width="96" alt="Buddy logo">

# Buddy for Paytm

### 🤝 An AI teammate for shopkeepers

**26 everyday shop problems. One Buddy.** Ask in Hindi or English, by voice or text.

<a href="https://buddy-merchant.vercel.app"><img src="https://img.shields.io/badge/%F0%9F%9A%80_Try_it_live-buddy--merchant.vercel.app-17864a?style=for-the-badge" alt="Try Buddy live" height="40"></a>

<sub>Open demo with a sample shop, shared by all visitors. The first visit can take a few seconds.</sub>

![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?logo=fastapi&logoColor=white)
![Sarvam](https://img.shields.io/badge/Voice-Sarvam_AI-f97316)
![Status](https://img.shields.io/badge/Status-Prototype-f59e0b)

[🎙️ Just speak](#️-just-speak-get-the-answer) · [🎬 Watch the video](#-watch-the-story) · [🧩 Problems and solutions](#-26-problems-26-solutions) · [🧠 How it works](#-how-it-works) · [🚀 Run it](#-run-it)

<img src="media/showcase.gif" width="900" alt="Sharma ji asks about money, a fake screenshot, udhaar, a missing TV and more; Buddy answers each one">

</div>

> ⚠️ **Prototype, not an official product.** It started as a Paytm × Sarvam hackathon project (Track 3). It is not affiliated with or endorsed by Paytm, Sarvam, WhatsApp, Meta, Google, Tally or Shiprocket; their names and logos belong to their owners. All data shown is sample data.

## 😟 The problem

Sharma ji runs an electronics shop. He sold **₹1,00,000**, but only **₹95,840** reached the bank. Then a customer shows a payment screenshot, a loan instalment bounces, a TV goes missing and parcels get stuck. Each answer sits in a different app, and he has no time to look.

## 💡 The solution

| | |
|---|---|
| 📱 **Buddy in the Paytm app** | Money, payment and loan problems: it explains, then fixes or raises a ticket |
| 💬 **Buddy on WhatsApp** | The shop's own work: udhaar, stock, orders, shipping, ads, accounts |
| 🔔 **Speaks first** | The Paytm-side agent spots a problem and tells Buddy with a signed message, before he asks |
| ✋ **You stay in charge** | Asks before it acts; large refunds go to a person |

## 🎙️ Just speak, get the answer

A shopkeeper is busy at the counter. With Buddy they **tap the mic, ask in Hindi or English the way they talk, and get the answer on screen and read aloud**. No menus to learn and no typing.

<img src="media/voice.jpg" alt="Tap the mic, speak, and Buddy shows and speaks the answer">

<sub>Voice uses Sarvam AI and needs a Sarvam API key on the server.</sub>

## 🎬 Watch the story

<div align="center">

<a href="https://youtu.be/y2ASGMUo57Q"><img src="media/video-cover.jpg" width="720" alt="Watch: where did 4,160 rupees go?"></a>

<a href="https://youtu.be/y2ASGMUo57Q"><img src="https://img.shields.io/badge/%E2%96%B6%EF%B8%8F_Watch_on_YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="Watch on YouTube" height="40"></a>

About 8½ minutes · Hinglish · all 26 problems with app screens · [download the file](media/buddy-demo.mp4)
<sub>Narration uses AI-generated voices.</sub>

</div>

## 🧩 26 problems, 26 solutions

✅ works in the prototype on sample data or the shop's records  ·  🧪 concept, scripted example

### 📱 In the Paytm app

<img src="media/app-money.jpg" alt="Payout deductions, fake screenshot, failed EDI and duplicate charge">

| # | 😟 Problem | 💡 What Buddy does | |
|--:|---|---|:-:|
| 1 | 💸 Bank got ₹4,160 less than the sale | Shows every deduction, line by line | ✅ |
| 2 | 🏦 "Is my settlement on hold?" | Checks bank status and says what is held | ✅ |
| 3 | 🔊 Soundbox returned, rent still charged | Books pickup, raises a ticket, stops rent | ✅ |
| 4 | ⏳ Customer paid, money not visible | Checks the UTR; says wait before giving goods | ✅ |
| 5 | 💳 Customer charged twice | Finds both and starts the refund | ✅ |
| 6 | 🕵️ Payment screenshot looks doubtful | Checks the ledger and warns | ✅ |
| 7 | ↩️ Large refund | Above the safe limit, sends it to a person | ✅ |
| 8 | 📅 Loan instalment failed | Explains it is not a default; 1-tap UPI link | ✅ |
| 9 | 📄 Loan closure letter (NOC) | Shows balance, charge and NOC date | ✅ |
| 10 | 📉 Sales are falling | Reads 6 months and suggests what to stock | ✅ |
| 11 | 🛡️ Chargeback arrives | Alerts first, prepares delivery proof | ✅ |
| 12 | ⚠️ Cash will fall short tomorrow | Alerts first, offers a 2-day EDI pause | ✅ |
| 13 | 📦 Send the delivery proof | One "yes", and the held money is released | ✅ |
| 14 | 🔁 Change bank account | Sends a secure link | ✅ |
| 15 | 🔇 Soundbox not speaking | Raises a ticket with details filled in | ✅ |

<img src="media/app-alerts.jpg" alt="Chargeback alert, cash shortfall alert, falling sales and Soundbox fault">

### 💬 On WhatsApp

<img src="media/wa-shop.jpg" alt="Udhaar, missing stock, supplier order and current stock">

| # | 😟 Problem | 💡 What Buddy does | |
|--:|---|---|:-:|
| 16 | 📒 Who owes me money? | Totals, oldest first, reminder drafts | ✅ |
| 17 | 📦 What is in stock? | Group-wise stock with low items | ✅ |
| 18 | 📺 6 TVs came, only 5 here | Shows when the sixth one was sold | ✅ |
| 19 | 🛒 What to reorder? | Drafts the supplier order to edit and approve | ✅ |
| 20 | 🚚 Parcels to send, one stuck | Pickups, delays, returns, cash on delivery | 🧪 |
| 21 | 🪔 Need more customers for Diwali | Drafts an ad; no spend without a yes | 🧪 |
| 22 | 🛍️ Is my catalog up to date? | Price list, views and what to fix | 🧪 |
| 23 | 🧾 Accounts and GST | Tally sync status and a file for the CA | 🧪 |
| 24 | 💰 Today's collections | By type, pending and doubtful | 🧪 |
| 25 | 🎧 Too many customer questions | Answers common ones, passes on the rest | 🧪 |
| 26 | 🎤 "Prepare today's work" | Drafts the day's jobs; you approve | 🧪 |

<img src="media/wa-growth.jpg" alt="Shipping, ads, Tally and customer support">

## 🧠 How it works

```mermaid
flowchart LR
    S(["🧑‍💼 Shopkeeper<br/>voice or text"]) --> B["🤝 Merchant Buddy"]
    B --> C{"🔐 Consent"}
    C -- agent to agent --> P["Paytm-side agent"]
    P --> D["📊 Data"] & R["🛡️ Risk"] & F["🔧 Fix"] & L["📒 Ledger"]
    B --> W["💬 Shop work<br/>udhaar · stock · orders"]
    V["🎙️ Sarvam voice"] <--> B
```

### 🤖 The agent mesh
<img src="media/how-mesh.jpg" alt="Merchant Buddy, intent and consent agents on the merchant side; the Paytm agent and its specialists on the other">

### 🔍 How a problem is detected
Known phrases, then Sarvam's LLM, then a close match, then keyword rules. Amounts, UTRs and order ids are read with patterns.

<img src="media/how-detect.jpg" alt="Four levels of intent detection and the resulting intent">

### 🔁 How the two agents talk (A2A)
`POST /a2a/dispatch` with a consent token. The Paytm side checks the request, then runs its four sub-agents in order. The sub-agents are rule-based, so money decisions are repeatable.

<img src="media/how-a2a.jpg" alt="Request envelope from Merchant Buddy, four checks and four sub-agents on the Paytm side">

### 🔔 The Paytm agent speaks first
It watches its ledger and sends a signed alert (HMAC-SHA256) when it finds a chargeback, a bounced EDI or a short settlement. Nothing is acted on without the merchant's yes.

<img src="media/how-alert.jpg" alt="Paytm agent detects a problem and Buddy shows it on the home screen">

### ⚙️ One question, end to end
<img src="media/how-backend.jpg" alt="Voice to text, Buddy, Paytm agent, text to voice and the answer on screen">

### 💬 WhatsApp tools (concept)
<img src="media/agents-whatsapp.jpg" alt="Buddy connected to Tally, Shiprocket, payments, warehouse, support and ads">

## 🛠️ Built with

**React + Vite** · **FastAPI** · **Sarvam AI** (speech and language) · **SQLite** · **agent-to-agent** hand-offs with consent

## 🔎 What is real and what is simulated

Login, udhaar, stock, expiry, bills and the problem flows run for real on sample data. Nothing is sent to WhatsApp, no money moves and no partner service is connected.

<details>
<summary><b>Full list of what is simulated</b></summary>


This is a working prototype. These screens look and behave like the finished product, but have **no real account
or service behind them**. They appear only when `BUDDY_SIMULATOR=1`; leave it empty for real shops.

| Screen | What really happens |
|---|---|
| Buddy on WhatsApp (showcase below the app on desktop) | A WhatsApp-style chat with its agent mesh. Summary, reorder list and catalog use the shop's real records; nothing goes to WhatsApp and no "Send" or "Approve" button sends anything |
| Shipping, in WhatsApp | One hardcoded order. "Book pickup" books nothing |
| Ads, in WhatsApp | Hardcoded campaign and reach. No ad is published and no money is spent |
| Bill photo, in WhatsApp | The photo is not read. Every photo gives the same two items, which are added to real stock if approved |
| Test events | Stand in for events from the payments side |

The agents in the WhatsApp mesh are fixed rule-based flows, not language models.

Tally, Shiprocket, Paytm, Meta, Google and WhatsApp logos (`frontend/public/brand/tools/`) are trademarks of
their owners, shown for the prototype only. Buddy is not affiliated with or endorsed by them. Courier, supplier and reach numbers on the cards are examples.

To fill an account with the Sharma Electronics sample shop (it deletes that account's records first):
`cd services/merchant_agent && python sample_shop.py <mobile> --replace`

The daily views for shipping, marketing and catalog are hardcoded examples, as are the notes, "reminder sent"
and "recovered this month" in the udhaar view.

"Prepare today's work", the Tally, customer support and payments views, the task counter and the tool hub
are scripted examples. Only "Download Tally file" in that view produces a real file, from the shop's records.

Settlement, loan and payment screens use sample data. The Tally file has not been verified by importing it into Tally.

</details>

## 🗂️ Services

| Port | Service |
|---|---|
| 8001 | `services/sarvam_service`: Sarvam STT / TTS / LLM / document vision |
| 8002 | `services/paytm_agent`: Paytm's agent mesh + employee console |
| 8003 | `services/merchant_agent`: Merchant AI Buddy (A2A orchestrator) |
| 3000 | `frontend`: merchant app + live decision trace |

Data lives in `data/seed`. Optional persistence is in `supabase/`.

## 🚀 Run it
Needs **Python 3.10+** (3.11 preferred) and **Node 20+**.

```bash
cp .env.example .env        # then put your SARVAM_API_KEY in .env (without it Sarvam runs in mock mode)
python run.py               # first run installs everything (~2 min), then starts all four
```
Open **http://localhost:3000**. The Paytm employee console is at http://localhost:8002/. Logs from all four are
shown together, labelled per service. **Ctrl+C stops everything and frees the ports.**

| Command | What it does |
|---|---|
| `python run.py` | Dev: 8001 + 8002 + 8003 + frontend on 3000, with frontend hot-reload |
| `python run.py prod` | Everything on **one port** (http://localhost:8080), exactly like the deployment |
| `python run.py test` | All test suites (Sarvam, Paytm, Merchant) + a frontend production build |
| `python run.py smoke` | Starts the one-port stack, plays the demo through it (settlement, fake screenshot, cashflow → EDI pause, khata, console), then stops it. Sarvam runs in mock mode; add `--live` to use your key |
| `python run.py eval` | Short live eval: 23 Hindi/English questions scored on intent, right fact and right language (needs the Sarvam key) |
| `python run.py stop` | Frees ports 3000, 8001–8003, 8080 if something was left running |
| `python run.py setup` | Reinstall dependencies (done automatically when the requirements change) |

## 🧪 Try it in 5 minutes
1. `python run.py`, then open http://localhost:3000. The header should say **Live services**.
2. Press **▶ Play guided demo**: settlement → chargeback PoD → fake screenshot → cashflow alert.
3. Tap **"हाँ, EDI 2 दिन रोक दो"**. The ledger on the right should show Loan EDI **PAUSED** and chargeback #9981 **RELEASED**.
4. Open **खाता**: GST ITC ₹261 logged, reconciled, with a Tally CSV export.
5. Press **Reset** before the next run.

## 🎙️ If voice doesn't work
- Header says **"Voice off: Sarvam key missing"**, or `run.py` prints **MOCK**: put `SARVAM_API_KEY` in `.env` and restart.
  Without it the app still works through the preset buttons and the **"या यहाँ लिखिए…"** box.
- The buddy only answers questions about this merchant's Paytm business. Anything else, or speech it couldn't make
  out, gets a polite "please rephrase" instead of a guessed answer.
- `REPLY_LLM=1` in `.env` lets Sarvam's LLM phrase the replies (default: tested templates, which are exact and faster).

## ☁️ Deploy
Set `PAYTM_ALERTS=1` and `ALERT_MERCHANT_PHONE` to let the Paytm-side agent watch its ledger and send signed alerts to
Buddy on its own (chargeback, bounced EDI, short settlement). The live demo has it on, with the sample shop.

The live demo runs on Vercel from the root `Dockerfile` (`vercel deploy --prod`) with `PORT=8080`, `BUDDY_DEMO=1`,
`BUDDY_SIMULATOR=1`, `UDHAAR_DB=/tmp/buddy.db`, `REPLY_LLM=0`, the Sarvam settings and `SARVAM_API_KEY`.
`BUDDY_DEMO=1` removes the login and shares one sample shop; never set it for a real shop.

Other options:
One Railway service from the root `Dockerfile`, no Vercel needed. See [deploy/README.md](deploy/README.md).

---

<sub>👥 Started as a team hackathon project; see the commit history.</sub>
