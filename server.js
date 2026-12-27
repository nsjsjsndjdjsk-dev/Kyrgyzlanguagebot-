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

// Простое хранилище (в памяти + JSON-файл)
const DATA_FILE = path.join(__dirname, 'payments.json');

function loadPayments() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch (e) { /* игнорируем */ }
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

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'index.html')));

// ============ Telegram Bot: обработка платежей ============

// pre_checkout_query — обязательный ответ в течение 10 секунд
bot.on('pre_checkout_query', (query) => {
  // Для MVP всегда подтверждаем
  bot.answerPreCheckoutQuery(query.id, true).catch((err) => {
    console.error('answerPreCheckoutQuery error:', err);
  });
});

// successful_payment — сохранение статуса оплаты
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

// ============ API для Mini App ============

// Проверка статуса оплаты пользователя
app.get('/api/status/:userId', (req, res) => {
  const userId = req.params.userId;
  const record = payments[userId];
  res.json({ paid: record ? record.paid : false });
});

// Создание ссылки на оплату через Telegram Stars
app.post('/api/create-invoice', async (req, res) => {
  const { userId } = req.body;

  if (!userId) {
    return res.status(400).json({ error: 'userId обязателен' });
  }

  try {
    // createInvoiceLink: XTR, provider_token пустой
    const invoiceLink = await bot.createInvoiceLink(
      'Полный доступ к курсу кыргызского языка',
      'Открывает все вопросы и бесконечные жизни',
      `full_access_${userId}_${Date.now()}`,
      '',                    // provider_token пустой для XTR
      'XTR',                 // валюта Telegram Stars
      [{ label: 'Полный доступ', amount: 50 }]
    );

    res.json({ invoiceLink });
  } catch (err) {
    console.error('createInvoiceLink error:', err);
    res.status(500).json({ error: 'Не удалось создать ссылку на оплату' });
  }
});

// ============ Запуск ============

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});

// Обработка ошибок polling
bot.on('polling_error', (err) => {
  console.error('Polling error:', err.message);
});
