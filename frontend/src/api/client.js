const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
).replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'feedback_analyzer_admin_token';
const ADMIN_EMAIL_KEY = 'feedback_analyzer_admin_email';

export function getAuthToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
}

export function setAuthSession(token, email) {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  if (email) {
    localStorage.setItem(ADMIN_EMAIL_KEY, email);
  }
}

export function getAdminEmail() {
  return localStorage.getItem(ADMIN_EMAIL_KEY) || '';
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(ADMIN_EMAIL_KEY);
}

export class ApiError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function apiRequest(path, options = {}) {
  const { method = 'GET', body, token } = options;
  const headers = {};

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      'Unable to reach the backend server. Check that the API is running and VITE_API_BASE_URL is correct.'
    );
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.message || `Request failed with status ${response.status}.`,
      data?.details || null
    );
  }

  return data;
}

export function fetchProducts() {
  return apiRequest('/api/products');
}

export function submitFeedback(payload) {
  return apiRequest('/api/feedback', {
    method: 'POST',
    body: payload,
  });
}

export function loginAdmin(email, password) {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
}

export function fetchAdminFeedback(token, filters = {}) {
  const params = new URLSearchParams();
  if (filters.productId) {
    params.set('productId', filters.productId);
  }
  if (filters.category) {
    params.set('category', filters.category);
  }
  const qs = params.toString();
  return apiRequest(`/api/feedback${qs ? `?${qs}` : ''}`, { token });
}

export function updateAdminFeedback(token, id, payload) {
  return apiRequest(`/api/feedback/${id}`, {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export function deleteAdminFeedback(token, id) {
  return apiRequest(`/api/feedback/${id}`, {
    method: 'DELETE',
    token,
  });
}

export function summarizeAdminInsights(token, filters = {}) {
  return apiRequest('/api/insights/summary', {
    method: 'POST',
    token,
    body: {
      productId: filters.productId || '',
      category: filters.category || '',
    },
  });
}

export function askAdminInsights(token, { question, productId, category }) {
  return apiRequest('/api/insights/ask', {
    method: 'POST',
    token,
    body: {
      question,
      productId: productId || '',
      category: category || '',
    },
  });
}
