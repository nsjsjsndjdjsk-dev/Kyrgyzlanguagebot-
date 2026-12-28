const express = require('express');
const TelegramBot = require('node-telegram-bot-api');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

if (!BOT_TOKEN) {
  console.error('BOT_TOKEN не установлен');
  process.exit(1);
}

const bot = new TelegramBot(BOT_TOKEN, { polling: true });
const WEBAPP_URL = 'https://kyrgyzlanguagebot.onrender.com/?v=3';

// ============ Работа с облачной базой Supabase ============
async function isUserPaid(userId) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/paid_users?id=eq.${userId}&select=id`, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      }
    });
    const data = await res.json();
    return Array.isArray(data) && data.length > 0;
  } catch (e) {
    console.error('Ошибка проверки Supabase:', e.message);
    return false;
  }
}

async function markUserPaid(userId) {
  if (!SUPABASE_URL || !SUPABASE_KEY) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/paid_users`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates'
      },
      body: JSON.stringify({ id: Number(userId) })
    });
  } catch (e) {
    console.error('Ошибка записи в Supabase:', e.message);
  }
}

// ============ Приветствие по команде /start ============
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  const firstName = msg.from.first_name || 'друг';

  const welcomeText =
    `Салам, ${firstName}! 🇰🇬\n\n` +
    `Добро пожаловать в тренажёр кыргызского языка в стиле Duolingo.\n\n` +
    `✨ <b>Что тебя ждёт внутри:</b>\n` +
    `• 15 бесплатных уровней с нуля\n` +
    `• Словарь и правила чтения букв ң, ө, ү\n` +
    `• Игровая система жизней и живые фразы\n\n` +
    `Нажми на кнопку ниже, чтобы начать первый урок 👇\n\n` +
    `📩 Сотрудничество и реклама: @loa5146`;

  bot.sendMessage(chatId, welcomeText, {
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [[{ text: '🚀 Начать учить кыргызский', web_app: { url: WEBAPP_URL } }]]
    }
  }).catch((err) => console.error('Ошибка /start:', err.message));
});

app.use(express.json());
app.use(express.static(__dirname));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ============ Обработка платежей Telegram Stars ============
bot.on('pre_checkout_query', (query) => {
  bot.answerPreCheckoutQuery(query.id, true).catch((err) => {
    console.error('answerPreCheckoutQuery error:', err);
  });
});

bot.on('successful_payment', async (msg) => {
  const userId = msg.from.id;
  await markUserPaid(userId);
  bot.sendMessage(userId, '✅ Оплата 25 Stars получена! Все 20 уровней и безлимитные жизни открыты навсегда.').catch(() => {});
});

// ============ API для Mini App ============
app.get('/api/status/:userId', async (req, res) => {
  const paid = await isUserPaid(req.params.userId);
  res.json({ paid });
});

app.post('/api/create-invoice', async (req, res) => {
  const { userId } = req.body;
  if (!userId) return res.status(400).json({ error: 'userId обязателен' });

  try {
    const invoiceLink = await bot.createInvoiceLink(
      'Полный доступ к курсу кыргызского языка',
      'Открывает уровни 16–20 и бесконечные жизни навсегда',
      `full_access_${userId}_${Date.now()}`,
      '',
      'XTR',
      [{ label: 'Полный доступ', amount: 25 }]
    );
    res.json({ invoiceLink });
  } catch (err) {
    console.error('createInvoiceLink error:', err);
    res.status(500).json({ error: 'Не удалось создать ссылку на оплату' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});

bot.on('polling_error', (err) => {
  console.error('Polling error:', err.message);
});
