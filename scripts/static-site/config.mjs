// BAO CHINESE — static site configuration.
// Change values here, then run: npm run build:site

export const SITE = {
  name: 'BAO CHINESE',

  // Social networks (opened in a new tab).
  social: {
    instagramUser: 'nabibullo_china',
    instagramUrl: 'https://www.instagram.com/nabibullo_china/',
    telegramUser: 'nabibullo_china',
    telegramUrl: 'https://t.me/nabibullo_china',
  },

  // Direct contact with the owner (homepage block + footer of every page).
  contacts: {
    telegramUser: 'nabibullo_china',
    // WhatsApp number in international format, digits only. Override with WHATSAPP_NUMBER at build time.
    whatsapp: String(process.env.WHATSAPP_NUMBER || '992908802800').replace(/\D/g, ''),
    whatsappMessage: 'Здравствуйте! Пишу с сайта BAO CHINESE.',
  },

  // Premium membership.
  premium: {
    price: '$6.50',
    priceAmount: 6.5,
    currency: 'USD',
    // Premium membership duration in days.
    durationDays: Number(process.env.BAO_PREMIUM_DAYS) || 30,
    // HSK 1 lessons 1..freeMaxLesson are free for everyone.
    freeMaxLesson: 15,
  },

  // Payment integration. Keep empty until a real provider is connected.
  // The UI never fakes a payment: Premium activates only after a verified response.
  payment: {
    provider: '', // e.g. 'paddle' | 'stripe' | 'cloudflare'
    checkoutUrl: '', // hosted checkout page URL from the provider
    // POST endpoint that verifies a payment: { sessionId } -> { active: true, expiresAt: ISO|null }
    verifyUrl: '',
  },
};

export const FREE = { level: 1, maxLesson: SITE.premium.freeMaxLesson };
export const isFreeLesson = (level, lessonNo) => level === FREE.level && lessonNo >= 1 && lessonNo <= FREE.maxLesson;
