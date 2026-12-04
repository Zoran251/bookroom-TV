const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_BOT_TOKEN_REGEX = /^[0-9]+:[A-Za-z0-9_-]{10,}$/;

function cleanEnvValue(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^["']+|["']+$/g, '').trim();
}

function cleanBotToken(value) {
  return cleanEnvValue(value).replace(/^bot(?=[0-9]+:)/i, '');
}

function escapeTelegramHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanString(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function formatTimestampSarajevo() {
  try {
    return new Intl.DateTimeFormat('bs-BA', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Europe/Sarajevo',
    }).format(new Date());
  } catch {
    return new Date().toISOString();
  }
}

export async function handleInquiryRequest(rawBody) {
  let body = rawBody;
  if (Buffer.isBuffer(body)) {
    body = body.toString('utf8');
  }
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return {
        status: 400,
        body: { ok: false, error: 'Neispravan JSON format zahtjeva.' },
      };
    }
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      status: 400,
      body: { ok: false, error: 'Neispravni podaci upita.' },
    };
  }

  const rawType = cleanString(body.inquiryType, 32).toLowerCase();
  const inquiryType = rawType === 'question' ? 'question' : 'presentation';
  const fullName = cleanString(body.fullName, 120);
  const hotelName = cleanString(body.hotelName, 140);
  const email = cleanString(body.email, 180);
  const roomsOrPhone = cleanString(body.roomsOrPhone, 120);
  const message = cleanString(body.message, 2000);
  const source = cleanString(body.source, 40) || 'web';

  if (fullName.length < 2) {
    return {
      status: 400,
      body: { ok: false, error: 'Unesite ime i prezime (najmanje 2 znaka).' },
    };
  }

  if (hotelName.length < 2) {
    return {
      status: 400,
      body: { ok: false, error: 'Unesite naziv vašeg hotela ili objekta.' },
    };
  }

  if (!EMAIL_REGEX.test(email)) {
    return {
      status: 400,
      body: { ok: false, error: 'Unesite ispravnu email adresu.' },
    };
  }

  if (inquiryType === 'question' && message.length < 3) {
    return {
      status: 400,
      body: { ok: false, error: 'Unesite vaše pitanje ili poruku.' },
    };
  }

  const botToken = cleanBotToken(process.env.TELEGRAM_BOT_TOKEN);
  const chatId = cleanEnvValue(process.env.TELEGRAM_CHAT_ID);

  if (!botToken || !chatId) {
    console.warn('[Inquiry API] Telegram obavještenja nisu konfigurisana (nedostaje TELEGRAM_BOT_TOKEN ili TELEGRAM_CHAT_ID).');
    return {
      status: 200,
      body: {
        ok: true,
        configured: false,
        telegramSent: false,
        reason: 'missing_env',
      },
    };
  }

  if (!SAFE_BOT_TOKEN_REGEX.test(botToken)) {
    console.error('[Inquiry API] TELEGRAM_BOT_TOKEN ima neispravan format.');
    return {
      status: 500,
      body: {
        ok: false,
        configured: true,
        telegramSent: false,
        reason: 'invalid_token_format',
        error: 'Format TELEGRAM_BOT_TOKEN varijable nije ispravan (treba biti npr. 123456789:ABC...).',
      },
    };
  }

  const heading = inquiryType === 'question'
    ? '✉️ <b>NOVO KONTAKT PITANJE — Bookroom TV</b>'
    : '📅 <b>NOVI ZAHTJEV ZA PREZENTACIJU — Bookroom TV</b>';

  const typeLabel = inquiryType === 'question'
    ? 'Kontakt / pitanje'
    : 'Zahtjev za prezentaciju';

  const lines = [
    heading,
    '',
    `📌 <b>Vrsta upita:</b> ${escapeTelegramHtml(typeLabel)}`,
    `👤 <b>Ime i prezime:</b> ${escapeTelegramHtml(fullName)}`,
    `🏨 <b>Hotel / objekat:</b> ${escapeTelegramHtml(hotelName)}`,
    `📧 <b>Email:</b> ${escapeTelegramHtml(email)}`,
    `📞 <b>Sobe / telefon:</b> ${escapeTelegramHtml(roomsOrPhone || 'Nije navedeno')}`,
    `💬 <b>Poruka / pitanje:</b>\n${escapeTelegramHtml(message || 'Nije navedeno')}`,
    '',
    `🕒 <b>Vrijeme:</b> ${escapeTelegramHtml(formatTimestampSarajevo())}`,
    `🔗 <b>Izvor:</b> ${escapeTelegramHtml(source)}`,
  ];

  const telegramEndpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;

  async function postToTelegram(payload) {
    const response = await fetch(telegramEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => null);
    return { response, data };
  }

  try {
    let { response, data } = await postToTelegram({
      chat_id: chatId,
      text: lines.join('\n'),
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });

    const firstDesc = typeof data?.description === 'string' ? data.description : '';
    if ((!response.ok || !data?.ok) && firstDesc.toLowerCase().includes('parse entities')) {
      const plainText = [
        inquiryType === 'question' ? 'NOVO KONTAKT PITANJE — Bookroom TV' : 'NOVI ZAHTJEV ZA PREZENTACIJU — Bookroom TV',
        '',
        `Vrsta upita: ${typeLabel}`,
        `Ime i prezime: ${fullName}`,
        `Hotel / objekat: ${hotelName}`,
        `Email: ${email}`,
        `Sobe / telefon: ${roomsOrPhone || 'Nije navedeno'}`,
        `Poruka / pitanje:\n${message || 'Nije navedeno'}`,
        '',
        `Vrijeme: ${formatTimestampSarajevo()}`,
        `Izvor: ${source}`,
      ].join('\n');
      ({ response, data } = await postToTelegram({
        chat_id: chatId,
        text: plainText,
        disable_web_page_preview: true,
      }));
    }

    if (!response.ok || !data?.ok) {
      const rawDescription = typeof data?.description === 'string' ? data.description : `HTTP ${response.status}`;
      const safeDescription = rawDescription.split(botToken).join('[REDACTED]');
      const lower = safeDescription.toLowerCase();
      console.error(`[Inquiry API] Telegram sendMessage failed: ${safeDescription}`);

      let reason = 'telegram_error';
      let userError = `Slanje Telegram obavještenja nije uspjelo (${safeDescription}).`;
      if (response.status === 401 || lower.includes('unauthorized') || (lower.includes('not found') && response.status === 404)) {
        reason = 'unauthorized';
        userError = `Telegram bot token nije prihvaćen (${safeDescription}). Provjerite TELEGRAM_BOT_TOKEN na Vercelu.`;
      } else if (lower.includes("can't send messages to the bot") || chatId === botToken.split(':')[0]) {
        reason = 'bot_chat_id';
        userError = 'U TELEGRAM_CHAT_ID ste unijeli ID bota umjesto vašeg ličnog Telegram ID-a — otvorite poseban chat sa @userinfobot u Telegram pretrazi, kliknite Start i kopirajte svoj lični Id na Vercel.';
      } else if (
        lower.includes('chat not found')
        || lower.includes('user not found')
        || lower.includes('peer_id_invalid')
        || lower.includes('blocked')
        || lower.includes('initiate conversation')
        || lower.includes('user is deactivated')
        || lower.includes('not a member')
        || lower.includes('administrator rights')
        || lower.includes('no rights to send')
      ) {
        reason = 'chat_not_started';
        userError = `Bot ne može poslati poruku na zadati Chat ID (${safeDescription}) — otvorite bota u Telegramu, kliknite Start (/start) i provjerite TELEGRAM_CHAT_ID.`;
      }

      return {
        status: 502,
        body: {
          ok: false,
          configured: true,
          telegramSent: false,
          reason,
          error: userError,
        },
      };
    }

    return {
      status: 200,
      body: {
        ok: true,
        configured: true,
        telegramSent: true,
      },
    };
  } catch (error) {
    const messageText = error instanceof Error ? error.name : 'UnknownError';
    console.error(`[Inquiry API] Telegram network error: ${messageText}`);
    return {
      status: 502,
      body: {
        ok: false,
        configured: true,
        telegramSent: false,
        error: 'Veza sa Telegram servisom nije uspjela.',
      },
    };
  }
}
