import api from './api';

export const getReport = (name, params = {}) =>
  api.get(`/reports/${name}`, { params }).then((r) => r.data.data);

export const downloadReportCsv = async (name, params = {}) => {
  const res = await api.get(`/reports/${name}`, {
    params: { ...params, format: 'csv' },
    responseType: 'blob',
  });
  const url = URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-report.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};
