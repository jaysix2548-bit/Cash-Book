/**
 * ============================================
 * Cash Book — รายรับรายจ่ายส่วนตัว
 * Main Application Script
 * ============================================
 */

// ============================================
// Global State
// ============================================

/** รายการทั้งหมดที่ดึงมาจาก API */
let allTransactions = [];

/** รายการที่กรองแล้ว */
let filteredTransactions = [];

/** สถานะกำลังโหลด */
let isLoading = false;

/** Chart instances */
let pieChartInstance = null;
let barChartInstance = null;

// ============================================
// API Module — เชื่อมต่อ Google Apps Script
// ============================================

const API = {
  /**
   * ดึงข้อมูลทั้งหมดจาก Google Sheets
   * @returns {Promise<Array>} รายการทั้งหมด
   */
  async fetchAll() {
    try {
      const url = `${CONFIG.API_URL}?action=getAll&t=${Date.now()}`;
      const response = await fetch(url);
      const result = await response.json();

      if (result.success) {
        const rawData = result.data || [];
        // ปรับรูปแบบวันที่ให้เป็น YYYY-MM-DD เสมอ เพื่อป้องกันข้อผิดพลาดในตัวกรองและกราฟ
        return rawData.map(t => {
          if (t.date) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date)) {
              const d = new Date(t.date);
              if (!isNaN(d.getTime())) {
                const year = d.getFullYear();
                const month = ('0' + (d.getMonth() + 1)).slice(-2);
                const day = ('0' + d.getDate()).slice(-2);
                t.date = `${year}-${month}-${day}`;
              }
            }
          }
          return t;
        });
      } else {
        throw new Error(result.message || 'Failed to fetch data');
      }
    } catch (error) {
      console.error('API.fetchAll Error:', error);
      throw error;
    }
  },

  /**
   * เพิ่มรายการใหม่
   * @param {Object} transaction - ข้อมูลรายการ
   * @returns {Promise<Object>}
   */
  async add(transaction) {
    try {
      const response = await fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          action: 'add',
          ...transaction
        })
      });
      const result = await response.json();

      if (!result.success) {
        throw new Error(result.message || 'Failed to add transaction');
      }
      return result.data;
    } catch (error) {
      console.error('API.add Error:', error);
      throw error;
    }
  },

  /**
   * แก้ไขรายการ
   * @param {Object} transaction - ข้อมูลรายการที่ต้องการแก้ไข (ต้องมี id)
   * @returns {Promise<Object>}
   */
  async update(transaction) {
    try {
      const response = await fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          action: 'update',
          ...transaction
        })
      });
      const result = await response.json();

      if (!result.success) {
        throw new Error(result.message || 'Failed to update transaction');
      }
      return result.data;
    } catch (error) {
      console.error('API.update Error:', error);
      throw error;
    }
  },

  /**
   * ลบรายการ
   * @param {string} id - ID ของรายการ
   * @returns {Promise<Object>}
   */
  async delete(id) {
    try {
      const response = await fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          action: 'delete',
          id: id
        })
      });
      const result = await response.json();

      if (!result.success) {
        throw new Error(result.message || 'Failed to delete transaction');
      }
      return result.data;
    } catch (error) {
      console.error('API.delete Error:', error);
      throw error;
    }
  }
};

// ============================================
// Formatter — จัดรูปแบบตัวเลขและวันที่
// ============================================

const Formatter = {
  /**
   * จัดรูปแบบตัวเลขเป็นสกุลเงินบาท
   * @param {number} amount - จำนวนเงิน
   * @returns {string} เช่น "฿1,234.00"
   */
  currency(amount) {
    return '฿' + Number(amount).toLocaleString('th-TH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  },

  thaiDate(dateStr) {
    if (!dateStr) return '-';

    let targetDateStr = dateStr;

    // ถ้าไม่ใช่รูปแบบ YYYY-MM-DD (เช่น มี GMT หรือตัวอักษรอื่น ๆ ปนมา)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        const year = d.getFullYear();
        const month = ('0' + (d.getMonth() + 1)).slice(-2);
        const day = ('0' + d.getDate()).slice(-2);
        targetDateStr = `${year}-${month}-${day}`;
      } else {
        return dateStr;
      }
    }

    const parts = targetDateStr.split('-');
    const day = parseInt(parts[2], 10);
    const monthIndex = parseInt(parts[1], 10) - 1;
    const year = parseInt(parts[0], 10);

    // ใช้ปี พ.ศ.
    const thaiYear = year + 543;
    const monthShort = CONFIG.THAI_MONTHS_SHORT[monthIndex] || '';

    return `${day} ${monthShort} ${thaiYear}`;
  },

  /**
   * ดึงเดือนจากวันที่
   * @param {string} dateStr - YYYY-MM-DD
   * @returns {number} เลขเดือน (1-12)
   */
  getMonth(dateStr) {
    if (!dateStr) return 0;
    return parseInt(dateStr.split('-')[1], 10);
  },

  /**
   * ดึงปีจากวันที่
   * @param {string} dateStr - YYYY-MM-DD
   * @returns {number}
   */
  getYear(dateStr) {
    if (!dateStr) return 0;
    return parseInt(dateStr.split('-')[0], 10);
  }
};

// ============================================
// Toast — แจ้งเตือน
// ============================================

const Toast = {
  /**
   * แสดง Toast notification
   * @param {string} message - ข้อความ
   * @param {'success'|'error'|'info'} type - ประเภท
   */
  show(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    const icons = {
      success: '✅',
      error: '❌',
      info: 'ℹ️'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    toast.innerHTML = `
      <span class="toast__icon">${icons[type]}</span>
      <span class="toast__message">${message}</span>
      <button class="toast__close" onclick="this.parentElement.remove()">✕</button>
    `;

    container.appendChild(toast);

    // Trigger animation
    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    // Auto remove after 3.5 seconds
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 350);
    }, 3500);
  }
};

// ============================================
// Confirm Dialog — ยืนยันก่อนลบ
// ============================================

const ConfirmDialog = {
  /** callback function เมื่อกดยืนยัน */
  _onConfirm: null,

  /**
   * แสดง Confirm Dialog
   * @param {string} message - ข้อความ
   * @param {Function} onConfirm - callback เมื่อยืนยัน
   */
  show(message, onConfirm) {
    const overlay = document.getElementById('confirmOverlay');
    const msgEl = document.getElementById('confirmMessage');

    msgEl.textContent = message;
    this._onConfirm = onConfirm;
    overlay.classList.add('active');

    // ตั้ง event listener สำหรับปุ่มยืนยัน
    const btnConfirm = document.getElementById('btnConfirmDelete');
    btnConfirm.onclick = async () => {
      if (this._onConfirm) {
        await this._onConfirm();
      }
      this.close();
    };
  },

  /** ปิด Confirm Dialog */
  close() {
    const overlay = document.getElementById('confirmOverlay');
    overlay.classList.remove('active');
    this._onConfirm = null;
  }
};

// ============================================
// Loading — แสดง/ซ่อน Loading
// ============================================

const Loading = {
  /** แสดง Loading overlay */
  show() {
    document.getElementById('loadingOverlay').classList.add('active');
  },

  /** ซ่อน Loading overlay */
  hide() {
    document.getElementById('loadingOverlay').classList.remove('active');
  },

  /** แสดง Skeleton loading ในตาราง */
  showSkeleton() {
    document.getElementById('incomeTableSkeleton').style.display = 'block';
    document.getElementById('expenseTableSkeleton').style.display = 'block';
    document.getElementById('incomeTableBody').innerHTML = '';
    document.getElementById('expenseTableBody').innerHTML = '';
    document.getElementById('incomeEmptyState').style.display = 'none';
    document.getElementById('expenseEmptyState').style.display = 'none';
  },

  /** ซ่อน Skeleton loading */
  hideSkeleton() {
    document.getElementById('incomeTableSkeleton').style.display = 'none';
    document.getElementById('expenseTableSkeleton').style.display = 'none';
  }
};

// ============================================
// Modal — เปิด/ปิด Modal
// ============================================

const Modal = {
  /**
   * เปิด Modal สำหรับเพิ่มรายการ
   */
  open() {
    const overlay = document.getElementById('modalOverlay');
    const title = document.getElementById('modalTitle');

    title.textContent = 'เพิ่มรายการ';
    Form.reset();
    overlay.classList.add('active');

    // Focus ที่ category select
    setTimeout(() => {
      document.getElementById('formCategory').focus();
    }, 300);
  },

  /**
   * เปิด Modal สำหรับแก้ไขรายการ
   * @param {Object} transaction - ข้อมูลรายการที่ต้องการแก้ไข
   */
  openEdit(transaction) {
    const overlay = document.getElementById('modalOverlay');
    const title = document.getElementById('modalTitle');

    title.textContent = 'แก้ไขรายการ';
    Form.populate(transaction);
    overlay.classList.add('active');
  },

  /** ปิด Modal */
  close() {
    const overlay = document.getElementById('modalOverlay');
    overlay.classList.remove('active');
    Form.clearErrors();
  }
};

// ============================================
// Form — จัดการฟอร์ม
// ============================================

const Form = {
  /**
   * โหลดหมวดหมู่ทั้งหมดลงใน dropdown (แบ่งกลุ่มรายรับ/รายจ่าย)
   */
  loadCategories() {
    const select = document.getElementById('formCategory');
    select.innerHTML = '<option value="">— เลือกหมวดหมู่ —</option>';

    // สร้าง optgroup แยกรายรับ/รายจ่าย
    const incomeGroup = document.createElement('optgroup');
    incomeGroup.label = 'รายรับ';

    const expenseGroup = document.createElement('optgroup');
    expenseGroup.label = 'รายจ่าย';

    Object.entries(CONFIG.CATEGORIES).forEach(([name, type]) => {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      if (type === 'Income' || type === 'รายรับ') {
        incomeGroup.appendChild(option);
      } else {
        expenseGroup.appendChild(option);
      }
    });

    select.appendChild(incomeGroup);
    select.appendChild(expenseGroup);
  },

  /**
   * อัพเดท hint แสดงประเภทอัตโนมัติเมื่อเลือกหมวดหมู่
   */
  updateCategoryHint() {
    const category = document.getElementById('formCategory').value;
    const hint = document.getElementById('categoryHint');

    if (!category) {
      hint.textContent = '';
      hint.className = 'form-hint';
      return;
    }

    const type = CONFIG.getTypeByCategory(category);
    if (type === 'Income' || type === 'รายรับ') {
      hint.textContent = 'ระบบจัดเป็น: รายรับ';
      hint.className = 'form-hint form-hint--income';
    } else {
      hint.textContent = 'ระบบจัดเป็น: รายจ่าย';
      hint.className = 'form-hint form-hint--expense';
    }
  },

  /**
   * รีเซ็ตฟอร์ม
   */
  reset() {
    document.getElementById('formId').value = '';
    document.getElementById('formDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('formCategory').value = '';
    document.getElementById('formDescription').value = '';
    document.getElementById('formAmount').value = '';

    this.loadCategories();
    this.updateCategoryHint();
    this.clearErrors();
  },

  /**
   * เติมข้อมูลเข้าฟอร์มสำหรับแก้ไข
   * @param {Object} transaction - ข้อมูลรายการ
   */
  populate(transaction) {
    this.loadCategories();

    document.getElementById('formId').value = transaction.id;
    document.getElementById('formDate').value = transaction.date;
    document.getElementById('formCategory').value = transaction.category;
    document.getElementById('formDescription').value = transaction.description || '';
    document.getElementById('formAmount').value = transaction.amount;

    this.updateCategoryHint();
  },

  /**
   * Validate ฟอร์ม
   * @returns {boolean} ผ่าน validation หรือไม่
   */
  validate() {
    let isValid = true;
    this.clearErrors();

    const date = document.getElementById('formDate').value;
    const category = document.getElementById('formCategory').value;
    const amount = document.getElementById('formAmount').value;

    if (!date) {
      this.showError('formDate', 'errorDate');
      isValid = false;
    }

    if (!category) {
      this.showError('formCategory', 'errorCategory');
      isValid = false;
    }

    if (!amount || parseFloat(amount) <= 0) {
      this.showError('formAmount', 'errorAmount');
      isValid = false;
    }

    return isValid;
  },

  /**
   * แสดง error สำหรับ field
   * @param {string} fieldId - ID ของ input
   * @param {string} errorId - ID ของ error message
   */
  showError(fieldId, errorId) {
    document.getElementById(fieldId).classList.add('error');
    document.getElementById(errorId).classList.add('visible');
  },

  /** ล้าง error ทั้งหมด */
  clearErrors() {
    document.querySelectorAll('.form-control.error').forEach(el => {
      el.classList.remove('error');
    });
    document.querySelectorAll('.form-error.visible').forEach(el => {
      el.classList.remove('visible');
    });
  },

  /**
   * Submit ฟอร์ม — เพิ่มหรือแก้ไขรายการ
   * ประเภท (Income/Expense) จะถูกคำนวณอัตโนมัติจากหมวดหมู่
   */
  async submit() {
    if (!this.validate()) return;

    const id = document.getElementById('formId').value;
    const category = document.getElementById('formCategory').value;
    const type = CONFIG.getTypeByCategory(category); // คำนวณอัตโนมัติ

    const transaction = {
      date: document.getElementById('formDate').value,
      type: type,
      category: category,
      description: document.getElementById('formDescription').value.trim(),
      amount: parseFloat(document.getElementById('formAmount').value)
    };

    const btnSubmit = document.getElementById('btnSubmit');
    btnSubmit.disabled = true;
    btnSubmit.textContent = '⏳ กำลังบันทึก...';

    try {
      if (id) {
        // แก้ไข
        transaction.id = id;
        await API.update(transaction);
        Toast.show('แก้ไขรายการสำเร็จ', 'success');
      } else {
        // เพิ่มใหม่
        await API.add(transaction);
        Toast.show('บันทึกสำเร็จ', 'success');
      }

      Modal.close();
      await App.loadData();
    } catch (error) {
      Toast.show('เกิดข้อผิดพลาด: ' + error.message, 'error');
    } finally {
      btnSubmit.disabled = false;
      btnSubmit.textContent = 'บันทึกข้อมูล';
    }
  }
};

// ============================================
// Filter — กรองข้อมูล
// ============================================

const Filter = {
  /**
   * ตั้งค่าตัวเลือกเดือนและปี
   */
  populateOptions() {
    const months = document.getElementById('filterMonth');
    const years = document.getElementById('filterYear');
    const categories = document.getElementById('filterCategory');

    // เดือน
    months.innerHTML = '<option value="">ทุกเดือน</option>';
    CONFIG.THAI_MONTHS.forEach((name, i) => {
      const option = document.createElement('option');
      option.value = i + 1;
      option.textContent = name;
      months.appendChild(option);
    });

    // ปี — ดึงจากข้อมูลจริง
    const yearSet = new Set();
    allTransactions.forEach(t => {
      const y = Formatter.getYear(t.date);
      if (y) yearSet.add(y);
    });

    // ถ้ายังไม่มีข้อมูล ใช้ปีปัจจุบัน
    const currentYear = new Date().getFullYear();
    if (yearSet.size === 0) yearSet.add(currentYear);

    const sortedYears = Array.from(yearSet).sort((a, b) => b - a);
    years.innerHTML = '<option value="">ทุกปี</option>';
    sortedYears.forEach(y => {
      const option = document.createElement('option');
      option.value = y;
      option.textContent = y + 543; // แสดงเป็น พ.ศ.
      years.appendChild(option);
    });

    // หมวดหมู่ — ดึงจาก CONFIG.CATEGORIES
    const allCats = Object.keys(CONFIG.CATEGORIES);
    categories.innerHTML = '<option value="">ทุกหมวดหมู่</option>';
    allCats.forEach(cat => {
      const option = document.createElement('option');
      option.value = cat;
      option.textContent = cat;
      categories.appendChild(option);
    });
  },

  /**
   * กรองข้อมูลตามเงื่อนไข
   * @returns {Array} รายการที่กรองแล้ว
   */
  apply() {
    const month = document.getElementById('filterMonth').value;
    const year = document.getElementById('filterYear').value;
    const type = document.getElementById('filterType').value;
    const category = document.getElementById('filterCategory').value;
    const search = document.getElementById('filterSearch').value.trim().toLowerCase();

    filteredTransactions = allTransactions.filter(t => {
      // กรองตามเดือน
      if (month && Formatter.getMonth(t.date) !== parseInt(month)) return false;

      // กรองตามปี
      if (year && Formatter.getYear(t.date) !== parseInt(year)) return false;

      // กรองตามประเภท
      if (type && t.type !== type) return false;

      // กรองตามหมวดหมู่
      if (category && t.category !== category) return false;

      // ค้นหา
      if (search) {
        const searchIn = `${t.description} ${t.category} ${t.amount}`.toLowerCase();
        if (!searchIn.includes(search)) return false;
      }

      return true;
    });

    // เรียงจากล่าสุดก่อน
    filteredTransactions.sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    return filteredTransactions;
  },

  /**
   * ตั้ง event listeners สำหรับ filters
   */
  init() {
    const filterIds = ['filterMonth', 'filterYear', 'filterType', 'filterCategory'];
    filterIds.forEach(id => {
      document.getElementById(id).addEventListener('change', () => {
        this.apply();
        UI.render();
      });
    });

    // ค้นหา — debounce 300ms
    let searchTimeout;
    document.getElementById('filterSearch').addEventListener('input', () => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => {
        this.apply();
        UI.render();
      }, 300);
    });
  }
};

// ============================================
// UI — แสดงผลข้อมูล
// ============================================

const UI = {
  /**
   * Render ทุกส่วนของ UI
   */
  render() {
    this.renderDashboard();
    this.renderTable();
    this.renderCharts();
  },

  /**
   * Render Dashboard Cards
   */
  renderDashboard() {
    const data = filteredTransactions;

    const totalIncome = data
      .filter(t => t.type === 'Income' || t.type === 'รายรับ')
      .reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0);

    const totalExpense = data
      .filter(t => t.type === 'Expense' || t.type === 'รายจ่าย')
      .reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0);

    const balance = totalIncome - totalExpense;

    document.getElementById('totalIncome').textContent = Formatter.currency(totalIncome);
    document.getElementById('totalExpense').textContent = Formatter.currency(totalExpense);
    document.getElementById('totalBalance').textContent = Formatter.currency(balance);
    document.getElementById('totalCount').textContent = data.length.toLocaleString();
  },

  /**
   * Render Transaction Tables
   */
  renderTable() {
    const incomeTbody = document.getElementById('incomeTableBody');
    const expenseTbody = document.getElementById('expenseTableBody');
    const incomeEmptyState = document.getElementById('incomeEmptyState');
    const expenseEmptyState = document.getElementById('expenseEmptyState');
    const incomeTableCount = document.getElementById('incomeTableCount');
    const expenseTableCount = document.getElementById('expenseTableCount');

    // Split transactions into income and expense
    const incomeTransactions = filteredTransactions.filter(t => t.type === 'Income' || t.type === 'รายรับ');
    const expenseTransactions = filteredTransactions.filter(t => t.type === 'Expense' || t.type === 'รายจ่าย');

    // Update counts
    incomeTableCount.textContent = `${incomeTransactions.length} รายการ`;
    expenseTableCount.textContent = `${expenseTransactions.length} รายการ`;

    // Render Income Table
    if (incomeTransactions.length === 0) {
      incomeTbody.innerHTML = '';
      incomeEmptyState.style.display = 'flex';
    } else {
      incomeEmptyState.style.display = 'none';
      incomeTbody.innerHTML = incomeTransactions.map(t => {
        return `
          <tr>
            <td>${Formatter.thaiDate(t.date)}</td>
            <td><span class="category-badge">${this.escapeHtml(t.category)}</span></td>
            <td class="col-desc">${this.escapeHtml(t.description || '-')}</td>
            <td class="amount--income">+${Formatter.currency(t.amount)}</td>
            <td>
              <div class="table-actions">
                <button class="btn-icon btn-icon--edit" onclick="App.editTransaction('${t.id}')" title="แก้ไข">✏️</button>
                <button class="btn-icon btn-icon--delete" onclick="App.deleteTransaction('${t.id}')" title="ลบ">🗑️</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    // Render Expense Table
    if (expenseTransactions.length === 0) {
      expenseTbody.innerHTML = '';
      expenseEmptyState.style.display = 'flex';
    } else {
      expenseEmptyState.style.display = 'none';
      expenseTbody.innerHTML = expenseTransactions.map(t => {
        return `
          <tr>
            <td>${Formatter.thaiDate(t.date)}</td>
            <td><span class="category-badge">${this.escapeHtml(t.category)}</span></td>
            <td class="col-desc">${this.escapeHtml(t.description || '-')}</td>
            <td class="amount--expense">-${Formatter.currency(t.amount)}</td>
            <td>
              <div class="table-actions">
                <button class="btn-icon btn-icon--edit" onclick="App.editTransaction('${t.id}')" title="แก้ไข">✏️</button>
                <button class="btn-icon btn-icon--delete" onclick="App.deleteTransaction('${t.id}')" title="ลบ">🗑️</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }
  },

  /**
   * Render Charts
   */
  renderCharts() {
    this.renderPieChart();
    this.renderBarChart();
  },

  /**
   * Render Pie Chart — สัดส่วนรายจ่ายตามหมวดหมู่
   */
  renderPieChart() {
    const wrapper = document.getElementById('pieChartWrapper');
    const canvas = document.getElementById('pieChart');

    // คำนวณรายจ่ายตามหมวดหมู่
    const expenseByCategory = {};
    filteredTransactions
      .filter(t => t.type === 'Expense' || t.type === 'รายจ่าย')
      .forEach(t => {
        if (!expenseByCategory[t.category]) {
          expenseByCategory[t.category] = 0;
        }
        expenseByCategory[t.category] += parseFloat(t.amount) || 0;
      });

    const labels = Object.keys(expenseByCategory);
    const data = Object.values(expenseByCategory);

    // ถ้าไม่มีข้อมูล
    if (labels.length === 0) {
      if (pieChartInstance) {
        pieChartInstance.destroy();
        pieChartInstance = null;
      }
      wrapper.innerHTML = `
        <div class="chart-empty">
          <div class="chart-empty__icon">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 8px;"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a10 10 0 0 1 10 10H12V2z"></path></svg>
          </div>
          <div class="chart-empty__text">ยังไม่มีข้อมูลรายจ่าย</div>
        </div>
      `;
      return;
    }

    // ถ้า canvas ถูกแทนที่ด้วย empty state ให้สร้างใหม่
    if (!document.getElementById('pieChart')) {
      wrapper.innerHTML = '<canvas id="pieChart"></canvas>';
    }

    const ctx = document.getElementById('pieChart').getContext('2d');

    // ทำลาย Chart เก่า
    if (pieChartInstance) {
      pieChartInstance.destroy();
    }

    // สีสำหรับ Pie Chart
    const colors = [
      '#6366F1', '#10B981', '#F43F5E', '#F59E0B',
      '#06B6D4', '#8B5CF6', '#14B8A6', '#0EA5E9',
      '#64748B', '#D946EF', '#EC4899', '#3B82F6'
    ];

    pieChartInstance = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{
          data: data,
          backgroundColor: colors.slice(0, labels.length),
          borderWidth: 2,
          borderColor: '#FFFFFF',
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              font: {
                family: 'Sarabun',
                size: 12
              },
              padding: 16,
              usePointStyle: true,
              pointStyleWidth: 8
            }
          },
          tooltip: {
            callbacks: {
              label: function(context) {
                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                const percentage = ((context.raw / total) * 100).toFixed(1);
                return `${context.label}: ${Formatter.currency(context.raw)} (${percentage}%)`;
              }
            },
            titleFont: { family: 'Prompt' },
            bodyFont: { family: 'Sarabun' }
          }
        }
      }
    });
  },

  /**
   * Render Bar Chart — เปรียบเทียบรายรับ-รายจ่ายรายเดือน
   */
  renderBarChart() {
    const wrapper = document.getElementById('barChartWrapper');

    // คำนวณรายรับ-รายจ่ายรายเดือน
    const monthlyData = {};
    allTransactions.forEach(t => {
      const month = t.date ? t.date.substring(0, 7) : null; // YYYY-MM
      if (!month) return;

      if (!monthlyData[month]) {
        monthlyData[month] = { income: 0, expense: 0 };
      }

      if (t.type === 'Income' || t.type === 'รายรับ') {
        monthlyData[month].income += parseFloat(t.amount) || 0;
      } else {
        monthlyData[month].expense += parseFloat(t.amount) || 0;
      }
    });

    const sortedMonths = Object.keys(monthlyData).sort();

    // ถ้าไม่มีข้อมูล
    if (sortedMonths.length === 0) {
      if (barChartInstance) {
        barChartInstance.destroy();
        barChartInstance = null;
      }
      wrapper.innerHTML = `
        <div class="chart-empty">
          <div class="chart-empty__icon">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 8px;"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
          </div>
          <div class="chart-empty__text">ยังไม่มีข้อมูลเปรียบเทียบ</div>
        </div>
      `;
      return;
    }

    // ถ้า canvas ถูกแทนที่ ให้สร้างใหม่
    if (!document.getElementById('barChart')) {
      wrapper.innerHTML = '<canvas id="barChart"></canvas>';
    }

    const ctx = document.getElementById('barChart').getContext('2d');

    // ทำลาย Chart เก่า
    if (barChartInstance) {
      barChartInstance.destroy();
    }

    // สร้าง labels ภาษาไทย
    const labels = sortedMonths.map(m => {
      const parts = m.split('-');
      const monthIndex = parseInt(parts[1], 10) - 1;
      const year = parseInt(parts[0], 10) + 543;
      return `${CONFIG.THAI_MONTHS_SHORT[monthIndex]} ${year}`;
    });

    barChartInstance = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'รายรับ',
            data: sortedMonths.map(m => monthlyData[m].income),
            backgroundColor: 'rgba(16, 185, 129, 0.85)',
            borderColor: '#10B981',
            borderWidth: 1,
            borderRadius: 6,
            borderSkipped: false
          },
          {
            label: 'รายจ่าย',
            data: sortedMonths.map(m => monthlyData[m].expense),
            backgroundColor: 'rgba(244, 63, 94, 0.85)',
            borderColor: '#F43F5E',
            borderWidth: 1,
            borderRadius: 6,
            borderSkipped: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              font: { family: 'Sarabun', size: 11 },
              callback: function(value) {
                return '฿' + value.toLocaleString();
              }
            },
            grid: {
              color: 'rgba(0,0,0,0.04)'
            }
          },
          x: {
            ticks: {
              font: { family: 'Sarabun', size: 11 }
            },
            grid: {
              display: false
            }
          }
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              font: {
                family: 'Prompt',
                size: 12,
                weight: 500
              },
              padding: 16,
              usePointStyle: true,
              pointStyleWidth: 8
            }
          },
          tooltip: {
            callbacks: {
              label: function(context) {
                return `${context.dataset.label}: ${Formatter.currency(context.raw)}`;
              }
            },
            titleFont: { family: 'Prompt' },
            bodyFont: { family: 'Sarabun' }
          }
        }
      }
    });
  },

  /**
   * Escape HTML เพื่อป้องกัน XSS
   * @param {string} text
   * @returns {string}
   */
  escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
};

// ============================================
// App — Main Application Controller
// ============================================

const App = {
  /**
   * เริ่มต้นแอปพลิเคชัน
   */
  async init() {
    console.log('🚀 Cash Book — Initializing...');

    // ตั้ง event listeners สำหรับ filters
    Filter.init();

    // ตั้ง keyboard shortcut: ESC ปิด Modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        Modal.close();
        ConfirmDialog.close();
      }
    });

    // คลิกนอก Modal เพื่อปิด
    document.getElementById('modalOverlay').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) Modal.close();
    });

    document.getElementById('confirmOverlay').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) ConfirmDialog.close();
    });

    // อัพเดท hint เมื่อเลือกหมวดหมู่ในฟอร์ม
    document.getElementById('formCategory').addEventListener('change', () => {
      Form.updateCategoryHint();
    });

    // โหลดข้อมูล
    await this.loadData();

    console.log('✅ Cash Book — Ready!');
  },

  /**
   * โหลดข้อมูลจาก API
   */
  async loadData() {
    Loading.showSkeleton();

    try {
      allTransactions = await API.fetchAll();

      // ตั้งค่า filter options
      Filter.populateOptions();

      // กรองและแสดงผล
      Filter.apply();
      UI.render();
    } catch (error) {
      console.error('Failed to load data:', error);

      // ถ้า API URL ยังไม่ได้ตั้งค่า
      if (CONFIG.API_URL.includes('YOUR_DEPLOYMENT_ID')) {
        Toast.show('กรุณาตั้งค่า API URL ใน config.js ก่อนใช้งาน', 'info');
      } else {
        Toast.show('ไม่สามารถโหลดข้อมูลได้ กรุณาลองใหม่', 'error');
      }

      // แสดง Empty State
      allTransactions = [];
      filteredTransactions = [];
      UI.render();
    } finally {
      Loading.hideSkeleton();
    }
  },

  /**
   * แก้ไขรายการ
   * @param {string} id - ID ของรายการ
   */
  editTransaction(id) {
    const transaction = allTransactions.find(t => String(t.id) === String(id));
    if (transaction) {
      Modal.openEdit(transaction);
    }
  },

  /**
   * ลบรายการ (แสดง confirm dialog ก่อน)
   * @param {string} id - ID ของรายการ
   */
  deleteTransaction(id) {
    const transaction = allTransactions.find(t => String(t.id) === String(id));
    if (!transaction) return;

    const message = `ต้องการลบรายการ "${transaction.description || transaction.category}" จำนวน ${Formatter.currency(transaction.amount)} หรือไม่?`;

    ConfirmDialog.show(message, async () => {
      Loading.show();
      try {
        await API.delete(id);
        Toast.show('ลบรายการสำเร็จ', 'success');
        await this.loadData();
      } catch (error) {
        Toast.show('ไม่สามารถลบรายการได้: ' + error.message, 'error');
      } finally {
        Loading.hide();
      }
    });
  }
};

// ============================================
// Initialize — เริ่มต้นเมื่อ DOM พร้อม
// ============================================
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
