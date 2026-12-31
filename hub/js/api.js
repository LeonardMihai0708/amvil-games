async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Cererea a eșuat.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  catalog: () => request("/api/catalog"),
  me: () => request("/api/auth/me"),
  register: (payload) => request("/api/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload) => request("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  logout: () => request("/api/auth/logout", { method: "POST" }),
  updateProfile: (payload) => request("/api/profile", { method: "PATCH", body: JSON.stringify(payload) }),
  library: () => request("/api/library"),
  progress: (gameId) => request(`/api/progress/${gameId}`),
};
