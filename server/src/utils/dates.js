export const startOfTodayKolkata = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type).value;
  return new Date(`${value('year')}-${value('month')}-${value('day')}T00:00:00+05:30`);
};
export const isExpired = (date) => new Date(date) < startOfTodayKolkata();
