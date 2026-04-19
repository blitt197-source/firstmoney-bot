import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { userDb, taskDb, withdrawalDb } from './database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../webapp')));

// Получить данные пользователя
app.get('/api/user/:userId', (req, res) => {
  try {
    const userId = parseInt(req.params.userId);
    const user = userDb.getByTelegramId(userId);
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    const referrals = userDb.getReferrals(userId);
    const botUsername = process.env.BOT_USERNAME || 'your_bot';
    
    res.json({
      balance: user.balance,
      referralsCount: user.referrals_count,
      referralCode: user.referral_code,
      referralLink: `https://t.me/${botUsername}?start=${user.referral_code}`,
      referrals: referrals.map(r => ({
        name: r.first_name,
        balance: r.balance
      }))
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Получить задания
app.get('/api/tasks/:userId', (req, res) => {
  try {
    const userId = parseInt(req.params.userId);
    const tasks = taskDb.getUserTasks(userId);
    
    res.json(tasks.map(task => ({
      id: task.id,
      title: task.title,
      description: task.description,
      reward: task.reward,
      completed: task.completed === 1,
      channelId: task.channel_id
    })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Выполнить задание
app.post('/api/tasks/:taskId/complete', async (req, res) => {
  try {
    const taskId = parseInt(req.params.taskId);
    const { userId } = req.body;
    
    const task = taskDb.getById(taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }
    
    if (taskDb.isCompleted(userId, taskId)) {
      return res.status(400).json({ error: 'Task already completed' });
    }
    
    // Отметить как выполненное
    taskDb.markCompleted(userId, taskId);
    userDb.updateBalance(userId, task.reward);
    
    res.json({ success: true, reward: task.reward });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Создать заявку на вывод
app.post('/api/withdraw', (req, res) => {
  try {
    const { userId, amount } = req.body;
    
    const user = userDb.getByTelegramId(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    if (amount < 100) {
      return res.status(400).json({ error: 'Minimum withdrawal is 100 FM' });
    }
    
    if (amount > user.balance) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }
    
    userDb.updateBalance(userId, -amount);
    withdrawalDb.create(userId, amount);
    
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// История выводов
app.get('/api/withdrawals/:userId', (req, res) => {
  try {
    const userId = parseInt(req.params.userId);
    const withdrawals = withdrawalDb.getByUser(userId);
    
    res.json(withdrawals.map(w => ({
      amount: w.amount,
      status: w.status,
      date: new Date(w.created_at).toLocaleDateString('ru-RU')
    })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`🌐 API сервер запущен на порту ${PORT}`);
});

export default app;
