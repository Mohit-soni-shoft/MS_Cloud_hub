# MS Cloud - Render par publish karne ki guide

Render par **ek hi service** banegi: website + backend + MQTT, sab ek address par.
- Admin (MS Cloud): `https://ms-cloud-xxxx.onrender.com/`
- Client (MS Client): `https://ms-cloud-xxxx.onrender.com/portal`
- MQTT worker 24x7 chalta rehta hai (Vercel jaisa page-open wala sync nahi).

## Step 1: GitHub
Is zip ko extract karo, saari files GitHub repo me upload karo (private repo). `Dockerfile` aur `render.yaml` repo ke sabse upar (root) dikhne chahiye.

## Step 2: Render
1. render.com -> **New -> Blueprint** -> GitHub repo chuno.
2. `ADMIN_PASSWORD` me apna strong password likho (`JWT_SECRET` apne aap banta hai).
3. **Apply / Deploy**. Pehli build me 5-8 minute lag sakte hain.
4. Ho jaye to `https://<aapka-url>.onrender.com/health` kholo -> `"status":"ok"`.
5. `/` par admin login (ID `admin`, wo password), `/portal` par customer login.

## Plan ke baare me (zaroori)
- `starter` plan (paid, ~$7/month) rakha hai kyunki database file ke liye **persistent disk** chahiye aur MQTT ko band nahi hona chahiye.
- **Free plan par:** 15 minute idle ke baad service so jati hai (MQTT band) aur har restart par SQLite data mit jata hai. Free me chalana ho to Render Postgres banao aur `DATABASE_URL` env var me uska URL daalo, aur `render.yaml` se `disk` hata do. Tab bhi service so jayegi.

## Dhyan rakho
- Default password `ChangeMe_123!` mat rakho.
- `JWT_SECRET` baad me mat badalna (saved passwords decrypt nahi honge).
- Sirf **1 instance** rakho (scale mat karo), kyunki MQTT worker isi process me hai.
- Local par `START.bat` pehle jaisa hi chalta hai.
