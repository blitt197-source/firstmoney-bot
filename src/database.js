import Database from 'better-sqlite3';

const db = new Database('database.db');

// Инициализация таблиц
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    telegram_id INTEGER UNIQUE NOT NULL,
    username TEXT,
    first_name TEXT,
    balance INTEGER DEFAULT 0,
    referrer_id INTEGER,
    referral_code TEXT UNIQUE NOT NULL,
    referrals_count INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (referrer_id) REFERENCES users(telegram_id)
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    reward INTEGER NOT NULL,
    channel_id TEXT,
    is_active INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS user_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    task_id INTEGER NOT NULL,
    completed INTEGER DEFAULT 0,
    completed_at DATETIME,
    FOREIGN KEY (user_id) REFERENCES users(telegram_id),
    FOREIGN KEY (task_id) REFERENCES tasks(id),
    UNIQUE(user_id, task_id)
  );

  CREATE TABLE IF NOT EXISTS withdrawals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(telegram_id)
  );
`);

// Генерация уникального реферального кода
function generateReferralCode() {
  return Math.random().toString(36).substring(2, 10).toUpperCase();
}

export const userDb = {
  create(telegramId, username, firstName, referrerId = null) {
    const code = generateReferralCode();
    const stmt = db.prepare(`
      INSERT INTO users (telegram_id, username, first_name, referrer_id, referral_code)
      VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run(telegramId, username, firstName, referrerId, code);
    return this.getByTelegramId(telegramId);
  },

  getByTelegramId(telegramId) {
    return db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(telegramId);
  },

  getByReferralCode(code) {
    return db.prepare('SELECT * FROM users WHERE referral_code = ?').get(code);
  },

  updateBalance(telegramId, amount) {
    db.prepare('UPDATE users SET balance = balance + ? WHERE telegram_id = ?').run(amount, telegramId);
  },

  incrementReferrals(telegramId) {
    db.prepare('UPDATE users SET referrals_count = referrals_count + 1 WHERE telegram_id = ?').run(telegramId);
  },

  getReferrals(telegramId) {
    return db.prepare('SELECT * FROM users WHERE referrer_id = ?').all(telegramId);
  }
};

export const taskDb = {
  create(type, title, description, reward, channelId = null) {
    const stmt = db.prepare(`
      INSERT INTO tasks (type, title, description, reward, channel_id)
      VALUES (?, ?, ?, ?, ?)
    `);
    return stmt.run(type, title, description, reward, channelId);
  },

  getAll() {
    return db.prepare('SELECT * FROM tasks WHERE is_active = 1').all();
  },

  getById(id) {
    return db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  },

  markCompleted(userId, taskId) {
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO user_tasks (user_id, task_id, completed, completed_at)
      VALUES (?, ?, 1, CURRENT_TIMESTAMP)
    `);
    return stmt.run(userId, taskId);
  },

  isCompleted(userId, taskId) {
    const result = db.prepare(`
      SELECT completed FROM user_tasks WHERE user_id = ? AND task_id = ?
    `).get(userId, taskId);
    return result?.completed === 1;
  },

  getUserTasks(userId) {
    return db.prepare(`
      SELECT t.*, ut.completed 
      FROM tasks t
      LEFT JOIN user_tasks ut ON t.id = ut.task_id AND ut.user_id = ?
      WHERE t.is_active = 1
    `).all(userId);
  }
};

export const withdrawalDb = {
  create(userId, amount) {
    const stmt = db.prepare(`
      INSERT INTO withdrawals (user_id, amount)
      VALUES (?, ?)
    `);
    return stmt.run(userId, amount);
  },

  getByUser(userId) {
    return db.prepare('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY created_at DESC').all(userId);
  },

  updateStatus(id, status) {
    db.prepare('UPDATE withdrawals SET status = ? WHERE id = ?').run(status, id);
  }
};

export default db;
