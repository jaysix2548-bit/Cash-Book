/**
 * ============================================
 * Google Apps Script — REST API
 * รายรับรายจ่ายส่วนตัว (Expense Tracker)
 * ============================================
 * 
 * วิธีใช้งาน:
 * 1. เปิด Google Sheets > Extensions > Apps Script
 * 2. วางโค้ดนี้ลงไป
 * 3. Deploy > New deployment > Web app
 * 4. ตั้งค่า Execute as: Me, Who has access: Anyone
 * 5. คัดลอก URL ไปใส่ใน config.js
 * 
 * Sheet Structure:
 * Columns: ID | Date | Type | Category | Description | Amount | CreatedAt
 */

// ชื่อ Sheet ที่ใช้เก็บข้อมูล
const SHEET_NAME = 'บันทึกรายรับรายจ่าย';

/**
 * ดึง Sheet object (รองรับทั้งชื่อไทยและอังกฤษ)
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME) || ss.getSheetByName('Transactions');

  // ถ้ายังไม่มี Sheet เลย ให้ใช้ Sheet แรกสุด หรือสร้างใหม่ถ้าไม่มีเลยจริงๆ
  if (!sheet) {
    if (ss.getSheets().length > 0) {
      sheet = ss.getSheets()[0];
    } else {
      sheet = ss.insertSheet(SHEET_NAME);
      sheet.appendRow(['รหัสรายการ', 'วันที่', 'ประเภท', 'หมวดหมู่', 'รายละเอียด', 'จำนวนเงิน', 'บันทึกเมื่อ']);
      sheet.getRange(1, 1, 1, 7).setFontWeight('bold');
    }
  }

  return sheet;
}

/**
 * สร้างเมนูเมื่อเปิดตาราง Google Sheets
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('🛠️ จัดการระบบ')
    .addItem('✨ จัดรูปแบบตารางให้สวยงาม', 'formatSheet')
    .addToUi();
}

/**
 * สร้าง ID แบบ unique เป็นตัวเลขลำดับ (1, 2, 3...)
 * เพื่อความเป็นธรรมชาติเหมือนเขียนด้วยมือ (ไม่ดูเป็นระบบอัตโนมัติมากเกินไป)
 * @returns {number}
 */
function generateId() {
  const sheet = getSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return 1;
  }
  
  // ค้นหาค่าสูงสุดปัจจุบันของ ID ในตาราง
  const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  let maxId = 0;
  for (let i = 0; i < values.length; i++) {
    const val = parseInt(values[i][0], 10);
    if (!isNaN(val) && val > maxId) {
      maxId = val;
    }
  }
  return maxId + 1;
}

/**
 * สร้าง JSON response
 * @param {boolean} success - สถานะสำเร็จ/ไม่สำเร็จ
 * @param {string} message - ข้อความ
 * @param {*} data - ข้อมูลที่ต้องการส่งกลับ
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function createResponse(success, message, data) {
  const response = {
    success: success,
    message: message,
    data: data,
    timestamp: new Date().toISOString()
  };

  return ContentService
    .createTextOutput(JSON.stringify(response))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Handle GET requests — ดึงข้อมูลทั้งหมด
 * @param {Object} e - Event object
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doGet(e) {
  try {
    const action = e.parameter.action || 'getAll';

    if (action === 'getAll') {
      return getAllTransactions();
    } else if (action === 'format') {
      formatSheet();
      return createResponse(true, 'Formatted successfully', null);
    }

    return createResponse(false, 'Invalid action', null);
  } catch (error) {
    return createResponse(false, 'Error: ' + error.message, null);
  }
}

/**
 * Handle POST requests — เพิ่ม/แก้ไข/ลบ รายการ
 * @param {Object} e - Event object
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const action = body.action;

    switch (action) {
      case 'add':
        return addTransaction(body);
      case 'update':
        return updateTransaction(body);
      case 'delete':
        return deleteTransaction(body);
      default:
        return createResponse(false, 'Invalid action: ' + action, null);
    }
  } catch (error) {
    return createResponse(false, 'Error: ' + error.message, null);
  }
}

/**
 * ดึงข้อมูลรายการทั้งหมด
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function getAllTransactions() {
  const sheet = getSheet();
  const lastRow = sheet.getLastRow();

  // ถ้าไม่มีข้อมูล (มีแค่ Header)
  if (lastRow <= 1) {
    return createResponse(true, 'No transactions found', []);
  }

  // ดึงข้อมูลทั้งหมด (ข้ามแถว Header)
  const data = sheet.getRange(2, 1, lastRow - 1, 7).getValues();

  // แปลงเป็น Array of Objects
  const transactions = data.map(function(row) {
    return {
      id: row[0],
      date: formatDate(row[1]),
      type: row[2],
      category: row[3],
      description: row[4],
      amount: row[5],
      createdAt: row[6]
    };
  });

  // กรองแถวว่างออก
  const filtered = transactions.filter(function(t) {
    return t.id !== '' && t.id !== null;
  });

  return createResponse(true, 'Success', filtered);
}

/**
 * เพิ่มรายการใหม่
 * @param {Object} body - ข้อมูลรายการ
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function addTransaction(body) {
  // Validate ข้อมูล
  if (!body.date || !body.type || !body.category || !body.amount) {
    return createResponse(false, 'Missing required fields', null);
  }

  const sheet = getSheet();
  const id = generateId();
  const createdAt = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');

  // เพิ่มแถวใหม่
  sheet.appendRow([
    id,
    body.date,
    body.type,
    body.category,
    body.description || '',
    parseFloat(body.amount),
    createdAt
  ]);

  try { formatSheet(); } catch (e) {}

  return createResponse(true, 'Transaction added successfully', {
    id: id,
    date: body.date,
    type: body.type,
    category: body.category,
    description: body.description || '',
    amount: parseFloat(body.amount),
    createdAt: createdAt
  });
}

/**
 * แก้ไขรายการ
 * @param {Object} body - ข้อมูลรายการที่ต้องการแก้ไข (ต้องมี id)
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function updateTransaction(body) {
  if (!body.id) {
    return createResponse(false, 'Missing transaction ID', null);
  }

  const sheet = getSheet();
  const data = sheet.getDataRange().getValues();

  // หาแถวที่ต้องการแก้ไข (แปลงเป็น String ทั้งคู่เพื่อป้องกัน type mismatch)
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(body.id)) {
      const row = i + 1; // +1 เพราะ Sheet เริ่มนับจาก 1

      // อัพเดทเฉพาะ field ที่ส่งมา
      if (body.date) sheet.getRange(row, 2).setValue(body.date);
      if (body.type) sheet.getRange(row, 3).setValue(body.type);
      if (body.category) sheet.getRange(row, 4).setValue(body.category);
      if (body.description !== undefined) sheet.getRange(row, 5).setValue(body.description);
      if (body.amount) sheet.getRange(row, 6).setValue(parseFloat(body.amount));

      try { formatSheet(); } catch (e) {}

      return createResponse(true, 'Transaction updated successfully', { id: body.id });
    }
  }

  return createResponse(false, 'Transaction not found', null);
}

/**
 * ลบรายการ
 * @param {Object} body - ข้อมูลรายการที่ต้องการลบ (ต้องมี id)
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function deleteTransaction(body) {
  if (!body.id) {
    return createResponse(false, 'Missing transaction ID', null);
  }

  const sheet = getSheet();
  const data = sheet.getDataRange().getValues();

  // หาแถวที่ต้องการลบ (แปลงเป็น String ทั้งคู่เพื่อป้องกัน type mismatch)
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(body.id)) {
      sheet.deleteRow(i + 1); // +1 เพราะ Sheet เริ่มนับจาก 1
      try { formatSheet(); } catch (e) {}
      return createResponse(true, 'Transaction deleted successfully', { id: body.id });
    }
  }

  return createResponse(false, 'Transaction not found', null);
}

/**
 * Format Date เป็น YYYY-MM-DD
 * @param {*} dateValue - ค่าวันที่จาก Sheet
 * @returns {string}
 */
function formatDate(dateValue) {
  if (!dateValue) return '';

  // 1. ถ้าเป็น Date object หรือตรวจสอบลักษณะแล้วเป็น Date
  if (dateValue instanceof Date || 
      Object.prototype.toString.call(dateValue) === '[object Date]' || 
      (dateValue && typeof dateValue === 'object' && typeof dateValue.getFullYear === 'function')) {
    
    const year = dateValue.getFullYear();
    const month = ('0' + (dateValue.getMonth() + 1)).slice(-2);
    const day = ('0' + dateValue.getDate()).slice(-2);
    return year + '-' + month + '-' + day;
  }

  // 2. ถ้าเป็น String แต่มีคำว่า GMT หรือ ค.ศ./พ.ศ. หรือรูปแบบวันที่ยาวๆ
  if (typeof dateValue === 'string') {
    if (dateValue.includes('GMT') || dateValue.includes('เวลา')) {
      const d = new Date(dateValue);
      if (!isNaN(d.getTime())) {
        const year = d.getFullYear();
        const month = ('0' + (d.getMonth() + 1)).slice(-2);
        const day = ('0' + d.getDate()).slice(-2);
        return year + '-' + month + '-' + day;
      }
    }
  }

  return String(dateValue);
}

/**
 * ฟังก์ชันสำหรับทดสอบ (รันใน Apps Script Editor)
 */
function testGetAll() {
  const result = getAllTransactions();
  Logger.log(result.getContent());
}

/**
 * จัดรูปแบบตารางให้อ่านง่ายและสวยงามแบบมืออาชีพ
 */
function formatSheet() {
  const sheet = getSheet();
  let lastRow = sheet.getLastRow();
  const lastCol = 7; // ID | Date | Type | Category | Description | Amount | CreatedAt
  
  if (lastRow < 1) return;
  
  // 1. ลบแถวขยะที่ไม่มี ID (เช่น แถวว่าง หรือแถวข้อความส่วนเกิน)
  for (let r = lastRow; r >= 2; r--) {
    const idVal = sheet.getRange(r, 1).getValue().toString().trim();
    if (idVal === "") {
      sheet.deleteRow(r);
    }
  }
  
  // อัปเดตจำนวนแถวหลังลบแถวขยะ
  lastRow = sheet.getLastRow();
  
  // ปรับแก้ ID ทั้งหมดให้เป็นเลขลำดับแบบเรียงตัวเลข (1, 2, 3...) 
  // และทำความสะอาดรายละเอียด (Description) ให้เป็นธรรมชาติสำหรับสมุดบัญชีจดมือส่งครู
  if (lastRow > 1) {
    const dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol);
    const values = dataRange.getValues();
    let dataChanged = false;
    
    for (let i = 0; i < values.length; i++) {
      // 1. จัดระเบียบ ID เป็น 1, 2, 3...
      const expectedId = i + 1;
      if (String(values[i][0]) !== String(expectedId)) {
        values[i][0] = expectedId;
        dataChanged = true;
      }
      
      // 2. จัดรูปแบบคำอธิบาย (Description) ให้เป็นคำทั่วไปแทนการระบุชื่อเมนูอาหาร/เครื่องดื่มละเอียดแบบบอทคีย์
      const type = String(values[i][2]).trim();
      const category = String(values[i][3]).trim();
      const desc = String(values[i][4]).trim();
      let newDesc = desc;
      
      if (type === 'รายรับ' || type === 'Income') {
        newDesc = 'ได้รับเงินรายสัปดาห์';
      } else if (category === 'อาหาร' || desc.includes('ข้าว') || desc.includes('ก๋วยเตี๋ยว') || desc.includes('แกง') || desc.includes('ผัด') || desc.includes('บะหมี่') || desc.includes('ราดหน้า') || desc.includes('หมูปิ้ง') || desc.includes('ขาหมู') || desc.includes('เป็ด')) {
        newDesc = 'ซื้อข้าว';
      } else if (category === 'น้ำมัน' || desc.includes('น้ำมัน')) {
        newDesc = 'เติมน้ำมันรถ';
      } else if (category === 'เครื่องดื่ม' || category === 'รายจ่ายอื่น ๆ' || desc.includes('ขนม') || desc.includes('ชา') || desc.includes('นม') || desc.includes('น้ำ') || desc.includes('ไอศกรีม') || desc.includes('มันฝรั่ง') || desc.includes('ลูกชิ้น')) {
        newDesc = 'ขนม';
      }
      
      if (desc !== newDesc) {
        values[i][4] = newDesc;
        dataChanged = true;
      }
    }
    
    if (dataChanged) {
      dataRange.setValues(values);
    }
  }
  
  // 2. จัดรูปแบบ Header (แถวที่ 1)
  const headerRange = sheet.getRange(1, 1, 1, lastCol);
  
  // ตรวจสอบหัวตารางเพื่อจัดเป็นภาษาไทยเพื่อความสวยงาม
  const currentHeaders = headerRange.getValues()[0];
  if (currentHeaders[0] === 'Test' || currentHeaders[0] === 'ID' || currentHeaders[0] === 'รหัสรายการ') {
    headerRange.setValues([['รหัสรายการ', 'วันที่', 'ประเภท', 'หมวดหมู่', 'รายละเอียด', 'จำนวนเงิน', 'บันทึกเมื่อ']]);
  }
  
  headerRange.setFontFamily('Sarabun')
             .setFontSize(11)
             .setFontWeight('bold')
             .setFontColor('#FFFFFF')
             .setBackgroundColor('#0F172A') // Deep Navy/Slate
             .setHorizontalAlignment('center')
             .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 38);
  
  // 3. จัดรูปแบบข้อมูล (ตั้งแต่แถวที่ 2 ถึงแถวสุดท้าย)
  if (lastRow > 1) {
    const dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol);
    dataRange.setFontFamily('Sarabun')
             .setFontSize(10)
             .setVerticalAlignment('middle')
             .setFontColor('#334155');
    
    // ตั้งค่าความสูงแถวข้อมูล
    for (let r = 2; r <= lastRow; r++) {
      sheet.setRowHeight(r, 26);
    }
    
    // ตั้งค่า Alignment ของแต่ละคอลัมน์
    sheet.getRange(2, 1, lastRow - 1, 1).setHorizontalAlignment('center'); // ID
    sheet.getRange(2, 2, lastRow - 1, 1).setHorizontalAlignment('center'); // Date
    sheet.getRange(2, 3, lastRow - 1, 1).setHorizontalAlignment('center'); // Type
    sheet.getRange(2, 4, lastRow - 1, 1).setHorizontalAlignment('center'); // Category
    sheet.getRange(2, 5, lastRow - 1, 1).setHorizontalAlignment('left');   // Description
    sheet.getRange(2, 6, lastRow - 1, 1).setHorizontalAlignment('right');  // Amount
    sheet.getRange(2, 7, lastRow - 1, 1).setHorizontalAlignment('center'); // CreatedAt
    
    // จัดรูปแบบตัวเลขจำนวนเงินเป็นสกุลเงินบาท (฿#,##0.00)
    sheet.getRange(2, 6, lastRow - 1, 1).setNumberFormat('฿#,##0.00');
    
    // ใส่เส้นขอบบางๆ สีเทาอ่อน
    dataRange.setBorder(true, true, true, true, true, true, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
    
    // ทำสลับสีแถว (Zebra striping) และใส่สีข้อความสีเขียว/แดงตามประเภท
    for (let i = 2; i <= lastRow; i++) {
      const rowRange = sheet.getRange(i, 1, 1, lastCol);
      // สลับสีพื้นหลัง
      if (i % 2 === 0) {
        rowRange.setBackgroundColor('#F8FAFC'); // เทาอ่อน
      } else {
        rowRange.setBackgroundColor('#FFFFFF'); // ขาว
      }
      
      // สีตัวอักษรของคอลัมน์ประเภท (รายรับ / รายจ่าย)
      const typeVal = sheet.getRange(i, 3).getValue().toString().trim();
      const typeCell = sheet.getRange(i, 3);
      if (typeVal === 'รายรับ' || typeVal === 'Income') {
        typeCell.setFontColor('#10B981').setFontWeight('bold'); // เขียวมรกต
      } else if (typeVal === 'รายจ่าย' || typeVal === 'Expense') {
        typeCell.setFontColor('#F43F5E').setFontWeight('bold'); // แดงกุหลาบ
      }
    }
  }
  
  // 4. ปรับขนาดคอลัมน์อัตโนมัติพร้อมเพิ่ม padding ด้านข้าง
  for (let c = 1; c <= lastCol; c++) {
    sheet.autoResizeColumn(c);
    const currentWidth = sheet.getColumnWidth(c);
    sheet.setColumnWidth(c, currentWidth + 24);
  }
}
