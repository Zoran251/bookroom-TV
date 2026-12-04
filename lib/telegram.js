const SAFE_BOT_TOKEN_REGEX = /^[0-9]+:[A-Za-z0-9_-]{10,}$/;

export function cleanEnvValue(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^["']+|["']+$/g, '').trim();
}

export function cleanBotToken(value) {
  return cleanEnvValue(value).replace(/^bot(?=[0-9]+:)/i, '');
}

export function escapeTelegramHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function cleanString(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function formatTimestampSarajevo() {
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

export function parseRequestBody(rawBody) {
  let body = rawBody;
  if (Buffer.isBuffer(body)) {
    body = body.toString('utf8');
  }
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return { ok: false, error: 'Neispravan JSON format zahtjeva.' };
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Neispravni podaci zahtjeva.' };
  }
  return { ok: true, body };
}

export async function sendTelegramNotification({ htmlText, plainText }) {
  const botToken = cleanBotToken(process.env.TELEGRAM_BOT_TOKEN);
  const chatId = cleanEnvValue(process.env.TELEGRAM_CHAT_ID);

  if (!botToken || !chatId) {
    console.warn('[Telegram API] Telegram obavještenja nisu konfigurisana (nedostaje TELEGRAM_BOT_TOKEN ili TELEGRAM_CHAT_ID).');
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
    console.error('[Telegram API] TELEGRAM_BOT_TOKEN ima neispravan format.');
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
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });

    const firstDesc = typeof data?.description === 'string' ? data.description : '';
    if ((!response.ok || !data?.ok) && plainText && firstDesc.toLowerCase().includes('parse entities')) {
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
      console.error(`[Telegram API] sendMessage failed: ${safeDescription}`);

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
    console.error(`[Telegram API] Network error: ${messageText}`);
    return {
      status: 502,
      body: {
        ok: false,
        configured: true,
        telegramSent: false,
        reason: 'network_error',
        error: 'Veza sa Telegram servisom nije uspjela.',
      },
    };
  }
}
