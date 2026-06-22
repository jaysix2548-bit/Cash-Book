# 💰 Cash Book — รายรับรายจ่ายส่วนตัว

เว็บแอปบันทึกรายรับรายจ่ายส่วนตัว สร้างด้วย HTML/CSS/JavaScript + Google Sheets เป็นฐานข้อมูล

![Preview](https://img.shields.io/badge/Status-Ready-22C55E?style=flat-square)
![Stack](https://img.shields.io/badge/Stack-HTML%20%7C%20CSS%20%7C%20JS-2563EB?style=flat-square)
![Database](https://img.shields.io/badge/Database-Google%20Sheets-34A853?style=flat-square)

---

## ✨ ฟีเจอร์

- ✅ บันทึกรายรับ / รายจ่าย
- ✅ แก้ไข / ลบ รายการ
- ✅ Dashboard สรุปยอด (รายรับ, รายจ่าย, คงเหลือ)
- ✅ กรองตามเดือน / ปี / ประเภท / หมวดหมู่
- ✅ ค้นหารายการ
- ✅ กราฟ Pie Chart (สัดส่วนรายจ่าย) + Bar Chart (เปรียบเทียบรายเดือน)
- ✅ Responsive ใช้งานได้ทั้ง Desktop และ Mobile
- ✅ UI สวยแบบ Modern Minimal

---

## 🛠️ Technology Stack

| ส่วน | เทคโนโลยี |
|------|-----------|
| Frontend | HTML5, CSS3, Vanilla JavaScript |
| Charts | Chart.js 4.x |
| Database | Google Sheets |
| Backend API | Google Apps Script |
| Deploy | GitHub Pages |
| Font | Prompt, Sarabun (Google Fonts) |

---

## 📋 ขั้นตอนการติดตั้ง

### 1. สร้าง Google Sheet

1. เปิด Google Sheets: [sheets.google.com](https://sheets.google.com)
2. สร้าง Spreadsheet ใหม่ ตั้งชื่อ **"Expense Tracker"**
3. ตั้งชื่อ Sheet แรกว่า **"Transactions"**
4. ใส่ Header ที่แถวแรก:

| A | B | C | D | E | F | G |
|---|---|---|---|---|---|---|
| ID | Date | Type | Category | Description | Amount | CreatedAt |

> 💡 **หมายเหตุ:** ถ้าใช้ Apps Script ที่ให้มา จะสร้าง Header อัตโนมัติเมื่อยังไม่มี Sheet "Transactions"

5. คัดลอก **Spreadsheet ID** จาก URL:
   ```
   https://docs.google.com/spreadsheets/d/{SPREADSHEET_ID}/edit
   ```

---

### 2. สร้าง Google Apps Script

1. ในหน้า Google Sheet ให้ไปที่เมนู **Extensions > Apps Script**
2. ลบโค้ดเก่าออกทั้งหมด
3. คัดลอกโค้ดจากไฟล์ `apps-script.gs` ไปวาง
4. กด **Save** (Ctrl+S)

---

### 3. Deploy Apps Script เป็น Web App

1. ไปที่ **Deploy > New deployment**
2. คลิกที่ ⚙️ (ไอคอนเกียร์) > เลือก **Web app**
3. ตั้งค่า:
   - **Description:** `Expense Tracker API v1`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
4. คลิก **Deploy**
5. คลิก **Authorize access** > เลือก Google Account > Allow
6. คัดลอก **Web app URL** ที่ได้

> ⚠️ **สำคัญ:** เก็บ URL นี้ไว้ จะต้องนำไปใส่ใน `config.js`

---

### 4. ตั้งค่า config.js

เปิดไฟล์ `config.js` และแก้ไข `API_URL`:

```javascript
const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/YOUR_ACTUAL_DEPLOYMENT_ID/exec',
  SPREADSHEET_ID: 'YOUR_SPREADSHEET_ID',
  // ...
};
```

แทนที่ `YOUR_ACTUAL_DEPLOYMENT_ID` ด้วย URL ที่ได้จากขั้นตอนที่ 3

---

### 5. ทดสอบในเครื่อง

เปิดไฟล์ `index.html` ด้วย browser หรือใช้ Live Server:

```bash
# ถ้าใช้ VS Code
# ติดตั้ง Live Server Extension แล้วกด Go Live

# หรือใช้ Python
python -m http.server 8000

# หรือใช้ npx
npx serve .
```

---

### 6. Deploy บน GitHub Pages

1. สร้าง Repository ใหม่บน GitHub
2. Push โค้ดขึ้นไป:

```bash
git init
git add .
git commit -m "Initial commit: Cash Book"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/cash-book.git
git push -u origin main
```

3. ไปที่ **Settings > Pages**
4. เลือก Source: **Deploy from a branch**
5. เลือก Branch: **main** / root
6. คลิก **Save**
7. รอ 1-2 นาที แล้วเข้าใช้งานที่: `https://YOUR_USERNAME.github.io/cash-book/`

---

## 📁 โครงสร้างไฟล์

```
Cash Book/
├── index.html       # หน้าหลัก
├── style.css        # CSS ทั้งหมด
├── script.js        # Logic ทั้งหมด
├── config.js        # การตั้งค่า API URL
├── apps-script.gs   # Google Apps Script (วางใน Apps Script Editor)
└── README.md        # ไฟล์นี้
```

---

## 🎨 Color Palette

| สี | Hex | ใช้สำหรับ |
|----|-----|---------|
| 🔵 Primary | `#2563EB` | ปุ่มหลัก, คงเหลือ |
| 🟢 Income | `#22C55E` | รายรับ |
| 🔴 Expense | `#EF4444` | รายจ่าย |
| 🟣 Count | `#8B5CF6` | จำนวนรายการ |
| ⬜ Background | `#F8FAFC` | พื้นหลัง |
| ⬜ Card | `#FFFFFF` | การ์ด |

---

## 📝 หมวดหมู่

### รายรับ (Income)
เงินเดือน, โบนัส, ฟรีแลนซ์, ขายของ, ดอกเบี้ย, อื่น ๆ

### รายจ่าย (Expense)
อาหาร, เครื่องดื่ม, เดินทาง, น้ำมัน, ค่าโทรศัพท์, อินเทอร์เน็ต, ค่าน้ำ, ค่าไฟ, ผ่อนของ, ช้อปปิ้ง, สุขภาพ, ความบันเทิง, การศึกษา, อื่น ๆ

> 💡 สามารถเพิ่มหมวดหมู่ใหม่ได้ใน `config.js`

---

## ⚡ อัพเดท Apps Script

เมื่อแก้ไขโค้ด Apps Script:

1. ไปที่ Apps Script Editor
2. วางโค้ดใหม่
3. ไปที่ **Deploy > Manage deployments**
4. คลิก ✏️ (Edit)
5. เปลี่ยน **Version** เป็น **New version**
6. คลิก **Deploy**

> ⚠️ URL จะไม่เปลี่ยน ไม่ต้องแก้ config.js

---

## 📄 License

MIT License — ใช้ได้ฟรี ดัดแปลงได้ตามใจ
