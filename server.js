const express = require('express');
const TelegramBot = require('node-telegram-bot-api');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN;

if (!BOT_TOKEN) {
  console.error('BOT_TOKEN не установлен');
  process.exit(1);
}

const bot = new TelegramBot(BOT_TOKEN, { polling: true });

const DATA_FILE = path.join(__dirname, 'payments.json');

function loadPayments() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch (e) {}
  return {};
}

function savePayments(data) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('Ошибка сохранения payments.json:', e);
  }
}

let payments = loadPayments();
// ============ Приветствие по команде /start ============
const WEBAPP_URL = 'https://kyrgyzlanguagebot.onrender.com/?v=3';

bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  const firstName = msg.from.first_name || 'друг';

  const welcomeText =
    `Салам, ${firstName}! 🇰🇬\n\n` +
    `Добро пожаловать в тренажёр кыргызского языка в стиле Duolingo.\n\n` +
    `✨ <b>Что тебя ждёт внутри:</b>\n` +
    `• 15 бесплатных уровней с нуля\n` +
    `• Понятный словарь и правила чтения ң, ө, ү\n` +
    `• Игровая система жизней и живые фразы\n\n` +
    `Нажми на кнопку ниже, чтобы начать первый урок 👇`;

  bot.sendMessage(chatId, welcomeText, {
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: '🚀 Начать учить кыргызский',
            web_app: { url: WEBAPP_URL }
          }
        ]
      ]
    }
  }).catch((err) => console.error('Ошибка /start:', err.message));
});

app.use(express.json());
app.use(express.static(__dirname));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

bot.on('pre_checkout_query', (query) => {
  bot.answerPreCheckoutQuery(query.id, true).catch((err) => {
    console.error('answerPreCheckoutQuery error:', err);
  });
});

bot.on('successful_payment', (msg) => {
  const userId = msg.from.id;
  const payment = msg.successful_payment;

  if (!payments[userId]) {
    payments[userId] = { paid: false, payments: [] };
  }

  payments[userId].paid = true;
  payments[userId].payments.push({
    chargeId: payment.telegram_payment_charge_id,
    amount: payment.total_amount,
    currency: payment.currency,
    date: new Date().toISOString()
  });

  savePayments(payments);
  bot.sendMessage(userId, '✅ Оплата получена! Полный доступ открыт.').catch(() => {});
});

app.get('/api/status/:userId', (req, res) => {
  const userId = req.params.userId;
  const record = payments[userId];
  res.json({ paid: record ? record.paid : false });
});

app.post('/api/create-invoice', async (req, res) => {
  const { userId } = req.body;

  if (!userId) {
    return res.status(400).json({ error: 'userId обязателен' });
  }

  try {
    const invoiceLink = await bot.createInvoiceLink(
      'Полный доступ к курсу кыргызского языка',
      'Открывает все вопросы и бесконечные жизни',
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
