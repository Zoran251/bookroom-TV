import {
  cleanString,
  escapeTelegramHtml,
  formatTimestampSarajevo,
  parseRequestBody,
  sendTelegramNotification,
} from './telegram.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function handleInquiryRequest(rawBody) {
  const parsed = parseRequestBody(rawBody);
  if (!parsed.ok) {
    return {
      status: 400,
      body: { ok: false, error: parsed.error },
    };
  }

  const body = parsed.body;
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

  const heading = inquiryType === 'question'
    ? '✉️ <b>NOVO KONTAKT PITANJE — Bookroom TV</b>'
    : '📅 <b>NOVI ZAHTJEV ZA PREZENTACIJU — Bookroom TV</b>';

  const typeLabel = inquiryType === 'question'
    ? 'Kontakt / pitanje'
    : 'Zahtjev za prezentaciju';

  const timestamp = formatTimestampSarajevo();

  const htmlText = [
    heading,
    '',
    `📌 <b>Vrsta upita:</b> ${escapeTelegramHtml(typeLabel)}`,
    `👤 <b>Ime i prezime:</b> ${escapeTelegramHtml(fullName)}`,
    `🏨 <b>Hotel / objekat:</b> ${escapeTelegramHtml(hotelName)}`,
    `📧 <b>Email:</b> ${escapeTelegramHtml(email)}`,
    `📞 <b>Sobe / telefon:</b> ${escapeTelegramHtml(roomsOrPhone || 'Nije navedeno')}`,
    `💬 <b>Poruka / pitanje:</b>\n${escapeTelegramHtml(message || 'Nije navedeno')}`,
    '',
    `🕒 <b>Vrijeme:</b> ${escapeTelegramHtml(timestamp)}`,
    `🔗 <b>Izvor:</b> ${escapeTelegramHtml(source)}`,
  ].join('\n');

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
    `Vrijeme: ${timestamp}`,
    `Izvor: ${source}`,
  ].join('\n');

  return sendTelegramNotification({ htmlText, plainText });
}
