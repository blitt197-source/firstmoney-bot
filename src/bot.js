import { Telegraf, Markup } from 'telegraf';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';
import dotenv from 'dotenv';
import { userDb, taskDb, withdrawalDb } from './database.js';

dotenv.config();

// Настройка прокси (если указан в .env)
const botOptions = {};
if (process.env.PROXY_URL) {
  const proxyUrl = process.env.PROXY_URL;
  if (proxyUrl.startsWith('socks')) {
    botOptions.telegram = { agent: new SocksProxyAgent(proxyUrl) };
  } else {
    botOptions.telegram = { agent: new HttpsProxyAgent(proxyUrl) };
  }
  console.log('🔒 Используется прокси');
}

const bot = new Telegraf(process.env.BOT_TOKEN, botOptions);

// Константы
const REFERRAL_REWARD = 500; // FM за каждого приглашенного
const REFERRAL_MILESTONE = 5; // Количество рефералов для бонуса
const MILESTONE_BONUS = 2500; // Бонус за достижение milestone

// Главное меню
function getMainMenu() {
  return Markup.keyboard([
    ['💰 Баланс', '👥 Рефералы'],
    ['📋 Задания', '💸 Вывод'],
    ['🚀 Открыть Mini App']
  ]).resize();
}

// Команда /start - только приветствие и Mini App
bot.start(async (ctx) => {
  const telegramId = ctx.from.id;
  const username = ctx.from.username || '';
  const firstName = ctx.from.first_name || 'Пользователь';
  
  let user = userDb.getByTelegramId(telegramId);
  
  // Обработка реферального кода
  const startPayload = ctx.startPayload;
  let referrerId = null;
  
  if (startPayload && !user) {
    const referrer = userDb.getByReferralCode(startPayload);
    if (referrer && referrer.telegram_id !== telegramId) {
      referrerId = referrer.telegram_id;
    }
  }
  
  // Создание нового пользователя
  if (!user) {
    user = userDb.create(telegramId, username, firstName, referrerId);
    
    // Награда рефереру
    if (referrerId) {
      userDb.updateBalance(referrerId, REFERRAL_REWARD);
      userDb.incrementReferrals(referrerId);
      
      const referrer = userDb.getByTelegramId(referrerId);
      
      // Проверка milestone
      if (referrer.referrals_count === REFERRAL_MILESTONE) {
        userDb.updateBalance(referrerId, MILESTONE_BONUS);
        try {
          await bot.telegram.sendMessage(
            referrerId,
            `🎉 Поздравляем! Вы пригласили ${REFERRAL_MILESTONE} друзей и получили бонус ${MILESTONE_BONUS} FM!`
          );
        } catch (e) {}
      }
      
      try {
        await bot.telegram.sendMessage(
          referrerId,
          `✅ По вашей ссылке зарегистрировался новый пользователь!\n💰 +${REFERRAL_REWARD} FM`
        );
      } catch (e) {}
    }
  }
  
  const welcomeText = `
👋 Привет, ${firstName}!

💰 Добро пожаловать в FirstMoney!

Зарабатывай FM приглашая друзей:
• ${REFERRAL_REWARD} FM за каждого друга
• ${MILESTONE_BONUS} FM за ${REFERRAL_MILESTONE} друзей

📊 Ваша статистика:
💰 Баланс: ${user.balance} FM
👥 Рефералов: ${user.referrals_count}

Используйте команды:
/app - Открыть приложение
/balance - Баланс
/referral - Реферальная ссылка
/tasks - Задания
/withdraw - Вывод средств
  `.trim();
  
  await ctx.reply(welcomeText);
});

// Команда /app - открыть Mini App
bot.command('app', async (ctx) => {
  const user = userDb.getByTelegramId(ctx.from.id);
  if (!user) {
    return ctx.reply('Используйте /start для начала работы');
  }
  
  const webAppUrl = `${process.env.WEBAPP_URL}?user_id=${ctx.from.id}`;
  
  await ctx.reply(
    '🚀 Откройте приложение FirstMoney',
    Markup.inlineKeyboard([
      [Markup.button.url('📱 Открыть в браузере', webAppUrl)]
    ])
  );
});

// Команда /balance
bot.command('balance', async (ctx) => {
  const user = userDb.getByTelegramId(ctx.from.id);
  if (!user) {
    return ctx.reply('Используйте /start для начала работы');
  }
  
  await ctx.reply(`💰 Ваш баланс: ${user.balance} FM (${user.balance} ₽)\n👥 Рефералов: ${user.referrals_count}`);
});

// Команда /referral
bot.command('referral', async (ctx) => {
  const user = userDb.getByTelegramId(ctx.from.id);
  if (!user) {
    return ctx.reply('Используйте /start для начала работы');
  }
  
  const botUsername = ctx.botInfo.username;
  const referralLink = `https://t.me/${botUsername}?start=${user.referral_code}`;
  
  const progress = Math.min(user.referrals_count, REFERRAL_MILESTONE);
  const progressBar = '█'.repeat(progress) + '░'.repeat(REFERRAL_MILESTONE - progress);
  
  const text = `
👥 Реферальная программа

Ваша ссылка:
${referralLink}

Код: ${user.referral_code}

💰 Награды:
• ${REFERRAL_REWARD} FM за каждого друга
• ${MILESTONE_BONUS} FM за ${REFERRAL_MILESTONE} друзей

Прогресс: ${progress}/${REFERRAL_MILESTONE}
${progressBar}

Приглашено: ${user.referrals_count} чел.
Заработано: ${user.referrals_count * REFERRAL_REWARD} FM
  `.trim();
  
  await ctx.reply(text, Markup.inlineKeyboard([
    [Markup.button.url('📤 Поделиться', `https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${encodeURIComponent('Присоединяйся к FirstMoney и зарабатывай! 💰')}`)]
  ]));
});

// Команда /tasks
bot.command('tasks', async (ctx) => {
  const user = userDb.getByTelegramId(ctx.from.id);
  if (!user) {
    return ctx.reply('Используйте /start для начала работы');
  }
  
  const tasks = taskDb.getUserTasks(ctx.from.id);
  
  if (tasks.length === 0) {
    return ctx.reply('Пока нет доступных заданий');
  }
  
  let text = '📋 Доступные задания:\n\n';
  const buttons = [];
  
  tasks.forEach((task) => {
    const status = task.completed ? '✅' : '⏳';
    text += `${status} ${task.title}\n💰 Награда: ${task.reward} FM\n${task.description}\n\n`;
    
    if (!task.completed && task.channel_id) {
      buttons.push([
        Markup.button.url('📺 Перейти в канал', `https://t.me/c/${Math.abs(task.channel_id).toString().substring(4)}`),
        Markup.button.callback('✅ Проверить', `task_${task.id}`)
      ]);
    }
  });
  
  await ctx.reply(text, Markup.inlineKeyboard(buttons));
});

// Обработка проверки задания
bot.action(/task_(\d+)/, async (ctx) => {
  const taskId = parseInt(ctx.match[1]);
  const userId = ctx.from.id;
  const task = taskDb.getById(taskId);
  
  if (!task) {
    return ctx.answerCbQuery('Задание не найдено');
  }
  
  if (taskDb.isCompleted(userId, taskId)) {
    return ctx.answerCbQuery('Вы уже выполнили это задание');
  }
  
  // Проверка подписки на канал
  if (task.type === 'channel_subscribe' && task.channel_id) {
    try {
      const member = await ctx.telegram.getChatMember(task.channel_id, userId);
      const isSubscribed = ['member', 'administrator', 'creator'].includes(member.status);
      
      if (!isSubscribed) {
        return ctx.answerCbQuery('Сначала подпишитесь на канал!', { show_alert: true });
      }
      
      // Выполнено
      taskDb.markCompleted(userId, taskId);
      userDb.updateBalance(userId, task.reward);
      
      await ctx.answerCbQuery(`✅ Задание выполнено! +${task.reward} FM`);
      await ctx.reply(`🎉 Поздравляем! Вы получили ${task.reward} FM за выполнение задания "${task.title}"`);
      
    } catch (error) {
      return ctx.answerCbQuery('Ошибка проверки подписки', { show_alert: true });
    }
  }
});

// Команда /withdraw
bot.command('withdraw', async (ctx) => {
  const user = userDb.getByTelegramId(ctx.from.id);
  if (!user) {
    return ctx.reply('Используйте /start для начала работы');
  }
  
  await ctx.reply(
    `💸 Вывод средств\n\nВаш баланс: ${user.balance} FM (${user.balance} ₽)\n\nМинимальная сумма: 100 FM\n\nОтправьте сумму для вывода числом.\nНапример: 500`,
    Markup.inlineKeyboard([[Markup.button.callback('❌ Отмена', 'cancel_withdraw')]])
  );
  
  // Сохраняем состояние ожидания суммы
  ctx.session = { awaitingWithdrawal: true };
});

bot.action('cancel_withdraw', async (ctx) => {
  ctx.session = {};
  await ctx.answerCbQuery('Отменено');
  await ctx.reply('Вывод отменён');
});

// Обработка ввода суммы для вывода
bot.on('text', async (ctx) => {
  if (ctx.session?.awaitingWithdrawal) {
    const amount = parseInt(ctx.message.text);
    const user = userDb.getByTelegramId(ctx.from.id);
    
    if (isNaN(amount) || amount < 100) {
      return ctx.reply('Минимальная сумма вывода: 100 FM');
    }
    
    if (amount > user.balance) {
      return ctx.reply(`Недостаточно средств. Ваш баланс: ${user.balance} FM`);
    }
    
    // Создание заявки на вывод
    userDb.updateBalance(ctx.from.id, -amount);
    withdrawalDb.create(ctx.from.id, amount);
    
    await ctx.reply(`✅ Заявка на вывод ${amount} FM создана!\n\nСредства будут переведены в течение 24 часов.`);
    
    // Уведомление админу
    if (process.env.ADMIN_ID) {
      try {
        await bot.telegram.sendMessage(
          process.env.ADMIN_ID,
          `💸 Новая заявка на вывод\n\nПользователь: ${user.first_name} (@${user.username})\nСумма: ${amount} FM\nID: ${ctx.from.id}`
        );
      } catch (e) {}
    }
    
    ctx.session = {};
  }
});

// Запуск бота
console.log('🔄 Запуск бота...');

bot.launch().then(() => {
  console.log('✅ Бот запущен!');
  console.log(`📱 Бот: @${bot.botInfo.username}`);
  console.log(`👤 Админ ID: ${process.env.ADMIN_ID}`);
  console.log(`📺 Канал ID: ${process.env.CHANNEL_ID}`);
  
  // Создание тестового задания
  const tasks = taskDb.getAll();
  if (tasks.length === 0 && process.env.CHANNEL_ID) {
    taskDb.create(
      'channel_subscribe',
      'Подписаться на канал',
      'Подпишитесь на наш канал и получите награду',
      100,
      process.env.CHANNEL_ID
    );
    console.log('✅ Создано тестовое задание');
  }
}).catch((err) => {
  console.error('❌ Ошибка запуска бота:', err);
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
