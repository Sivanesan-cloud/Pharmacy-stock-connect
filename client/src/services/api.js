import axios from 'axios';
const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1' });
api.interceptors.request.use((config) => { const token = localStorage.getItem('token'); if (token) config.headers.Authorization = `Bearer ${token}`; return config; });
api.interceptors.response.use((response) => response, (error) => {
  const url = error.config?.url || '';
  const isLoginRequest = url.endsWith('/auth/login');
  const isSessionCheck = url.endsWith('/auth/me');
  if (error.response?.status === 401 && !isLoginRequest && !isSessionCheck && localStorage.getItem('token')) {
    window.dispatchEvent(new Event('pharmastock:session-expired'));
  }
  return Promise.reject(error);
});
export default api;
