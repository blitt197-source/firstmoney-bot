// Инициализация Telegram WebApp
const tg = window.Telegram.WebApp;
tg.expand();
tg.ready();

// Получение ID пользователя из URL или Telegram
const urlParams = new URLSearchParams(window.location.search);
const userId = urlParams.get('user_id') || tg.initDataUnsafe?.user?.id;

if (!userId) {
  document.body.innerHTML = '<div style="padding: 20px; text-align: center;">Ошибка: не удалось получить ID пользователя</div>';
}

// API URL (замените на ваш)
const API_URL = window.location.origin;

// Данные пользователя
let userData = {
  balance: 0,
  referralsCount: 0,
  referralCode: '',
  referralLink: '',
  referrals: [],
  tasks: [],
  withdrawals: []
};

// Загрузка данных пользователя
async function loadUserData() {
  try {
    const response = await fetch(`${API_URL}/api/user/${userId}`);
    const data = await response.json();
    userData = { ...userData, ...data };
    updateMainTab();
  } catch (error) {
    console.error('Ошибка загрузки данных:', error);
  }
}

// Навигация между вкладками
document.querySelectorAll('.nav-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    const tabName = tab.dataset.tab;
    
    // Обновление активной вкладки
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    
    // Показ контента
    document.querySelectorAll('.tab-content').forEach(content => {
      content.classList.remove('active');
    });
    document.getElementById(tabName).classList.add('active');
    
    // Загрузка данных для вкладки
    loadTabData(tabName);
  });
});

// Загрузка данных для вкладки
function loadTabData(tabName) {
  switch(tabName) {
    case 'main':
      updateMainTab();
      break;
    case 'referrals':
      updateReferralsTab();
      break;
    case 'tasks':
      updateTasksTab();
      break;
    case 'withdraw':
      updateWithdrawTab();
      break;
  }
}

// Обновление главной вкладки
function updateMainTab() {
  document.getElementById('balance').textContent = `${userData.balance} FM`;
  document.getElementById('balanceRub').textContent = userData.balance;
  document.getElementById('referralsCount').textContent = userData.referralsCount;
  document.getElementById('earned').textContent = `${userData.referralsCount * 500} FM`;
  
  const progress = Math.min(userData.referralsCount, 5);
  const percentage = (progress / 5) * 100;
  document.getElementById('progressText').textContent = `${progress}/5`;
  document.getElementById('progressFill').style.width = `${percentage}%`;
}

// Обновление вкладки рефералов
async function updateReferralsTab() {
  await loadUserData();
  
  document.getElementById('referralLink').value = userData.referralLink;
  document.getElementById('referralCode').textContent = userData.referralCode;
  document.getElementById('refCount').textContent = userData.referralsCount;
  
  // Список рефералов
  const referralsList = document.getElementById('referralsList');
  if (userData.referrals.length === 0) {
    referralsList.innerHTML = '<div class="empty-state">Пока нет приглашенных друзей</div>';
  } else {
    referralsList.innerHTML = userData.referrals.map(ref => `
      <div class="referral-item">
        <span class="referral-name">${ref.name}</span>
        <span class="referral-balance">${ref.balance} FM</span>
      </div>
    `).join('');
  }
}

// Копирование реферальной ссылки
document.getElementById('copyBtn').addEventListener('click', () => {
  const link = document.getElementById('referralLink');
  link.select();
  document.execCommand('copy');
  
  tg.showPopup({
    title: 'Успешно!',
    message: 'Ссылка скопирована в буфер обмена',
    buttons: [{type: 'ok'}]
  });
});

// Поделиться ссылкой
document.getElementById('shareBtn').addEventListener('click', () => {
  const link = userData.referralLink;
  const text = 'Присоединяйся и зарабатывай! 💰';
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  tg.openTelegramLink(url);
});

// Обновление вкладки заданий
async function updateTasksTab() {
  try {
    const response = await fetch(`${API_URL}/api/tasks/${userId}`);
    userData.tasks = await response.json();
    
    const tasksList = document.getElementById('tasksList');
    if (userData.tasks.length === 0) {
      tasksList.innerHTML = '<div class="empty-state">Нет доступных заданий</div>';
    } else {
      tasksList.innerHTML = userData.tasks.map(task => `
        <div class="task-card">
          <div class="task-header">
            <span class="task-title">${task.completed ? '✅' : '⏳'} ${task.title}</span>
            <span class="task-reward">+${task.reward} FM</span>
          </div>
          <div class="task-description">${task.description}</div>
          <button class="task-btn ${task.completed ? 'completed' : ''}" 
                  onclick="completeTask(${task.id})"
                  ${task.completed ? 'disabled' : ''}>
            ${task.completed ? 'Выполнено' : 'Выполнить'}
          </button>
        </div>
      `).join('');
    }
  } catch (error) {
    console.error('Ошибка загрузки заданий:', error);
  }
}

// Выполнение задания
window.completeTask = async function(taskId) {
  const task = userData.tasks.find(t => t.id === taskId);
  if (!task) return;
  
  if (task.channelId) {
    // Открыть канал
    tg.openTelegramLink(`https://t.me/c/${Math.abs(task.channelId).toString().substring(4)}`);
    
    // Подтверждение подписки
    setTimeout(() => {
      tg.showPopup({
        title: 'Проверка',
        message: 'Вы подписались на канал?',
        buttons: [
          {id: 'yes', type: 'default', text: 'Да, подписался'},
          {id: 'no', type: 'cancel', text: 'Отмена'}
        ]
      }, async (buttonId) => {
        if (buttonId === 'yes') {
          try {
            const response = await fetch(`${API_URL}/api/tasks/${taskId}/complete`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ userId })
            });
            
            const data = await response.json();
            
            if (data.success) {
              task.completed = true;
              userData.balance += data.reward;
              await updateTasksTab();
              updateMainTab();
              
              tg.showPopup({
                title: 'Поздравляем! 🎉',
                message: `Вы получили ${data.reward} FM`,
                buttons: [{type: 'ok'}]
              });
            }
          } catch (error) {
            tg.showAlert('Ошибка выполнения задания');
          }
        }
      });
    }, 1000);
  }
};

// Обновление вкладки вывода
async function updateWithdrawTab() {
  await loadUserData();
  document.getElementById('withdrawBalance').textContent = `${userData.balance} FM`;
  
  // История выводов
  try {
    const response = await fetch(`${API_URL}/api/withdrawals/${userId}`);
    userData.withdrawals = await response.json();
    
    const historyDiv = document.getElementById('withdrawHistory');
    if (userData.withdrawals.length === 0) {
      historyDiv.innerHTML = '<div class="empty-state">История выводов пуста</div>';
    } else {
      historyDiv.innerHTML = userData.withdrawals.map(w => `
        <div class="history-item">
          <div>
            <div>${w.amount} FM</div>
            <div style="font-size: 12px; color: #999;">${w.date}</div>
          </div>
          <span class="history-status ${w.status}">${w.status === 'pending' ? 'В обработке' : 'Выполнено'}</span>
        </div>
      `).join('');
    }
  } catch (error) {
    console.error('Ошибка загрузки истории:', error);
  }
}

// Вывод средств
document.getElementById('withdrawBtn').addEventListener('click', async () => {
  const amount = parseInt(document.getElementById('withdrawAmount').value);
  
  if (!amount || amount < 100) {
    tg.showAlert('Минимальная сумма вывода: 100 FM');
    return;
  }
  
  if (amount > userData.balance) {
    tg.showAlert('Недостаточно средств на балансе');
    return;
  }
  
  tg.showPopup({
    title: 'Подтверждение',
    message: `Вывести ${amount} FM (${amount} ₽)?`,
    buttons: [
      {id: 'confirm', type: 'default', text: 'Подтвердить'},
      {id: 'cancel', type: 'cancel', text: 'Отмена'}
    ]
  }, async (buttonId) => {
    if (buttonId === 'confirm') {
      try {
        const response = await fetch(`${API_URL}/api/withdraw`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, amount })
        });
        
        const data = await response.json();
        
        if (data.success) {
          userData.balance -= amount;
          document.getElementById('withdrawAmount').value = '';
          await updateWithdrawTab();
          updateMainTab();
          
          tg.showPopup({
            title: 'Успешно!',
            message: 'Заявка на вывод создана. Средства поступят в течение 24 часов.',
            buttons: [{type: 'ok'}]
          });
        } else {
          tg.showAlert(data.error || 'Ошибка создания заявки');
        }
      } catch (error) {
        tg.showAlert('Ошибка создания заявки');
      }
    }
  });
});

// Инициализация при загрузке
document.addEventListener('DOMContentLoaded', async () => {
  // Загрузка данных пользователя
  await loadUserData();
  updateMainTab();
});
