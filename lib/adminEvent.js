import {
  cleanEnvValue,
  cleanString,
  escapeTelegramHtml,
  formatTimestampSarajevo,
  parseRequestBody,
  sendTelegramNotification,
} from './telegram.js';

const ALLOWED_EVENTS = new Set([
  'admin_signup',
  'hotel_header_updated',
  'module_entries_updated',
  'bookings_updated',
  'tv_pairing_created',
  'tv_pairing_revoked',
  'tv_pairing_deleted',
]);

const MODULE_LABELS = {
  hotelinfo: 'Hotelske informacije',
  restorani: 'Restorani i barovi',
  wellness: 'Wellness & beauty centri',
  sport: 'Sportske aktivnosti',
  okolica: 'Zanimljivosti u okolici',
  ponude: 'Posebne ponude',
  tv: 'TV kanali',
  radio: 'Radio stanice',
};

async function verifyAdminBearerToken(authHeader) {
  const supabaseUrl = cleanEnvValue(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL).replace(/\/+$/, '');
  const supabaseAnonKey = cleanEnvValue(process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY);

  // If Supabase URL/key are not present on this runtime (e.g. local storage mode), skip remote check.
  if (!supabaseUrl || !supabaseAnonKey) {
    return { skipped: true, user: null };
  }

  const rawHeader = typeof authHeader === 'string' ? authHeader.trim() : '';
  const match = rawHeader.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!token) {
    return { skipped: false, ok: false };
  }

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      return { skipped: false, ok: false };
    }
    const user = await response.json().catch(() => null);
    if (!user || !user.id) {
      return { skipped: false, ok: false };
    }
    return { skipped: false, ok: true, user };
  } catch {
    return { skipped: false, ok: false };
  }
}

export async function handleAdminEventRequest(rawBody, authHeader = '') {
  const parsed = parseRequestBody(rawBody);
  if (!parsed.ok) {
    return {
      status: 400,
      body: { ok: false, error: parsed.error },
    };
  }

  const body = parsed.body;
  const eventType = cleanString(body.eventType, 40);
  if (!ALLOWED_EVENTS.has(eventType)) {
    return {
      status: 400,
      body: { ok: false, error: 'Nepoznat tip admin događaja.' },
    };
  }

  let verifiedUsername = '';
  if (eventType !== 'admin_signup') {
    const authCheck = await verifyAdminBearerToken(authHeader);
    if (!authCheck.skipped && !authCheck.ok) {
      return {
        status: 401,
        body: { ok: false, error: 'Potrebna je validna admin prijava.' },
      };
    }
    if (authCheck.user) {
      const metaName = cleanString(authCheck.user.user_metadata?.admin_username, 80);
      const emailName = cleanString(authCheck.user.email, 120).replace(/@admins\.bookroom\.local$/i, '');
      verifiedUsername = metaName || emailName;
    }
  }

  const username = verifiedUsername || cleanString(body.username, 80) || 'Admin';
  const hotelName = cleanString(body.hotelName, 140) || 'Nepoznat hotel';
  const city = cleanString(body.city, 100);
  const moduleName = cleanString(body.moduleName, 40).toLowerCase();
  const roomNumber = cleanString(body.roomNumber, 30);
  const summary = cleanString(body.summary, 600);
  const itemCount = Number.isFinite(Number(body.itemCount))
    ? Math.max(0, Math.min(9999, Math.trunc(Number(body.itemCount))))
    : null;
  const timestamp = formatTimestampSarajevo();

  if (eventType === 'admin_signup' && (username.length < 2 || hotelName.length < 2)) {
    return {
      status: 400,
      body: { ok: false, error: 'Nedostaju podaci o registraciji.' },
    };
  }

  let htmlHeading = '⚙️ <b>IZMJENA U ADMIN PANELU — Bookroom TV</b>';
  let plainHeading = 'IZMJENA U ADMIN PANELU — Bookroom TV';
  const detailLinesHtml = [];
  const detailLinesPlain = [];

  if (eventType === 'admin_signup') {
    htmlHeading = '🆕 <b>NOVA REGISTRACIJA ADMINA — Bookroom TV</b>';
    plainHeading = 'NOVA REGISTRACIJA ADMINA — Bookroom TV';
    detailLinesHtml.push(`👤 <b>Korisničko ime:</b> ${escapeTelegramHtml(username)}`);
    detailLinesHtml.push(`🏨 <b>Hotel:</b> ${escapeTelegramHtml(hotelName)}`);
    if (city) detailLinesHtml.push(`📍 <b>Grad:</b> ${escapeTelegramHtml(city)}`);

    detailLinesPlain.push(`Korisničko ime: ${username}`);
    detailLinesPlain.push(`Hotel: ${hotelName}`);
    if (city) detailLinesPlain.push(`Grad: ${city}`);
  } else {
    detailLinesHtml.push(`👤 <b>Admin:</b> ${escapeTelegramHtml(username)}`);
    detailLinesHtml.push(`🏨 <b>Hotel:</b> ${escapeTelegramHtml(hotelName)}`);

    detailLinesPlain.push(`Admin: ${username}`);
    detailLinesPlain.push(`Hotel: ${hotelName}`);

    if (eventType === 'hotel_header_updated') {
      htmlHeading = '🏨 <b>IZMJENA PODATAKA HOTELA — Bookroom TV</b>';
      plainHeading = 'IZMJENA PODATAKA HOTELA — Bookroom TV';
      if (city) {
        detailLinesHtml.push(`📍 <b>Grad:</b> ${escapeTelegramHtml(city)}`);
        detailLinesPlain.push(`Grad: ${city}`);
      }
      if (summary) {
        detailLinesHtml.push(`📝 <b>Detalji:</b> ${escapeTelegramHtml(summary)}`);
        detailLinesPlain.push(`Detalji: ${summary}`);
      }
    } else if (eventType === 'module_entries_updated') {
      const moduleLabel = MODULE_LABELS[moduleName] || moduleName || 'Sekcija';
      htmlHeading = '📝 <b>IZMJENA SADRŽAJA MODULA — Bookroom TV</b>';
      plainHeading = 'IZMJENA SADRŽAJA MODULA — Bookroom TV';
      detailLinesHtml.push(`📂 <b>Sekcija:</b> ${escapeTelegramHtml(moduleLabel)}`);
      detailLinesPlain.push(`Sekcija: ${moduleLabel}`);
      if (itemCount !== null) {
        detailLinesHtml.push(`🔢 <b>Broj stavki:</b> ${itemCount}`);
        detailLinesPlain.push(`Broj stavki: ${itemCount}`);
      }
      if (summary) {
        detailLinesHtml.push(`📋 <b>Stavke:</b> ${escapeTelegramHtml(summary)}`);
        detailLinesPlain.push(`Stavke: ${summary}`);
      }
    } else if (eventType === 'bookings_updated') {
      htmlHeading = '📅 <b>IZMJENA REZERVACIJA — Bookroom TV</b>';
      plainHeading = 'IZMJENA REZERVACIJA — Bookroom TV';
      if (itemCount !== null) {
        detailLinesHtml.push(`🔢 <b>Ukupno rezervacija:</b> ${itemCount}`);
        detailLinesPlain.push(`Ukupno rezervacija: ${itemCount}`);
      }
      if (summary) {
        detailLinesHtml.push(`🚪 <b>Pregled:</b> ${escapeTelegramHtml(summary)}`);
        detailLinesPlain.push(`Pregled: ${summary}`);
      }
    } else if (eventType === 'tv_pairing_created') {
      htmlHeading = '📺 <b>DODAN NOVI TV UREĐAJ — Bookroom TV</b>';
      plainHeading = 'DODAN NOVI TV UREĐAJ — Bookroom TV';
      if (roomNumber) {
        detailLinesHtml.push(`🚪 <b>Soba:</b> ${escapeTelegramHtml(roomNumber)}`);
        detailLinesPlain.push(`Soba: ${roomNumber}`);
      }
      if (summary) {
        detailLinesHtml.push(`ℹ️ <b>Način:</b> ${escapeTelegramHtml(summary)}`);
        detailLinesPlain.push(`Način: ${summary}`);
      }
    } else if (eventType === 'tv_pairing_revoked') {
      htmlHeading = '⛔ <b>PONIŠTEN PRISTUP TV UREĐAJU — Bookroom TV</b>';
      plainHeading = 'PONIŠTEN PRISTUP TV UREĐAJU — Bookroom TV';
      if (roomNumber) {
        detailLinesHtml.push(`🚪 <b>Soba:</b> ${escapeTelegramHtml(roomNumber)}`);
        detailLinesPlain.push(`Soba: ${roomNumber}`);
      }
    } else if (eventType === 'tv_pairing_deleted') {
      htmlHeading = '🗑️ <b>OBRISAN TV UREĐAJ — Bookroom TV</b>';
      plainHeading = 'OBRISAN TV UREĐAJ — Bookroom TV';
      if (roomNumber) {
        detailLinesHtml.push(`🚪 <b>Soba:</b> ${escapeTelegramHtml(roomNumber)}`);
        detailLinesPlain.push(`Soba: ${roomNumber}`);
      }
    }
  }

  const htmlText = [
    htmlHeading,
    '',
    ...detailLinesHtml,
    '',
    `🕒 <b>Vrijeme:</b> ${escapeTelegramHtml(timestamp)}`,
  ].join('\n');

  const plainText = [
    plainHeading,
    '',
    ...detailLinesPlain,
    '',
    `Vrijeme: ${timestamp}`,
  ].join('\n');

  return sendTelegramNotification({ htmlText, plainText });
}
