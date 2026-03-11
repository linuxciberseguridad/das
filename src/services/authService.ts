
export const API_URL = '/api';

export const authService = {
  async register(userData: any) {
    const response = await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData),
    });
    return response.json();
  },

  async login(credentials: any) {
    const response = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    });
    const data = await response.json();
    if (data.token) {
      localStorage.setItem('bwp_token', data.token);
      localStorage.setItem('bwp_user', JSON.stringify(data.user));
    }
    return data;
  },

  async verifyEmail(token: string) {
    const response = await fetch(`${API_URL}/auth/verify/${token}`);
    return response.json();
  },

  async forgotPassword(email: string) {
    const response = await fetch(`${API_URL}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    return response.json();
  },

  async resetPassword(token: string, newPassword: any) {
    const response = await fetch(`${API_URL}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });
    return response.json();
  },

  async updateProfile(profileData: any) {
    const token = localStorage.getItem('bwp_token');
    const response = await fetch(`${API_URL}/user/profile`, {
      method: 'PUT',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(profileData),
    });
    const data = await response.json();
    if (data.id) {
      localStorage.setItem('bwp_user', JSON.stringify(data));
    }
    return data;
  },

  async getDevices() {
    const token = localStorage.getItem('bwp_token');
    const response = await fetch(`${API_URL}/devices`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    return response.json();
  },

  async deleteDevice(id: number) {
    const token = localStorage.getItem('bwp_token');
    const response = await fetch(`${API_URL}/devices/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    return response.json();
  },

  async getIncidents() {
    const token = localStorage.getItem('bwp_token');
    const response = await fetch(`${API_URL}/incidents`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    return response.json();
  },

  logout() {
    localStorage.removeItem('bwp_token');
    localStorage.removeItem('bwp_user');
    window.location.hash = '#/login';
  },

  getCurrentUser() {
    const user = localStorage.getItem('bwp_user');
    return user ? JSON.parse(user) : null;
  },

  isAuthenticated() {
    return !!localStorage.getItem('bwp_token');
  }
};
