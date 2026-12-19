// إعدادات السوق والتبادل الافتراضية (يعدّلها المسؤول من لوحة الإدارة)
export const ECON_DEFAULTS = {
  marketFeePct: 5,          // رسوم السوق تُحرق (تقلل التضخم)
  minPrice: 10, maxPrice: 1000000,
  auctionMinIncPct: 5, auctionMinHours: 1, auctionMaxHours: 72,
  tradeExpireHours: 24, maxListingsPerUser: 20,
};
