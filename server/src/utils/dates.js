export const startOfTodayKolkata = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type).value;
  return new Date(`${value('year')}-${value('month')}-${value('day')}T00:00:00+05:30`);
};
export const isExpired = (date) => new Date(date) < startOfTodayKolkata();
export const daysToExpiry = (date) => Math.floor((new Date(date) - startOfTodayKolkata()) / 86400000);
export const todayKolkataDateString = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
export const endOfDayKolkata = (date) => new Date(`${todayKolkataDateString(new Date(date))}T23:59:59.999+05:30`);
export const isWithinOperatingHours = (operatingHours, now = new Date()) => {
  const startStr = operatingHours?.start || '09:00';
  const endStr = operatingHours?.end || '21:00';
  const toMinutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour').value) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute').value);
  const current = hour * 60 + minute;
  return current >= toMinutes(startStr) && current <= toMinutes(endStr);
};
export const financialYear = (date = new Date()) => { const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'numeric' }).formatToParts(date); const year = Number(parts.find(p => p.type === 'year').value); const month = Number(parts.find(p => p.type === 'month').value); const start = month >= 4 ? year : year - 1; return `${start}-${String((start + 1) % 100).padStart(2, '0')}`; };
