export const startOfTodayKolkata = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type).value;
  return new Date(`${value('year')}-${value('month')}-${value('day')}T00:00:00+05:30`);
};
export const isExpired = (date) => new Date(date) < startOfTodayKolkata();
export const financialYear = (date = new Date()) => { const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'numeric' }).formatToParts(date); const year = Number(parts.find(p => p.type === 'year').value); const month = Number(parts.find(p => p.type === 'month').value); const start = month >= 4 ? year : year - 1; return `${start}-${String((start + 1) % 100).padStart(2, '0')}`; };
