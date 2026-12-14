const API = import.meta.env.VITE_API_URL || "http://localhost:5000";
export function getToken() {
  return localStorage.getItem("villora_token");
}
export function setSession(token, user) {
  localStorage.setItem("villora_token", token);
  localStorage.setItem("villora_user", JSON.stringify(user));
}
export function clearSession() {
  localStorage.removeItem("villora_token");
  localStorage.removeItem("villora_user");
}
export function getUser() {
  try {
    return JSON.parse(localStorage.getItem("villora_user"));
  } catch {
    return null;
  }
}
export async function api(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (getToken()) headers.Authorization = `Bearer ${getToken()}`;
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const data = await response
    .json()
    .catch(() => ({ message: "Unexpected server response." }));
  if (!response.ok) throw new Error(data.message || "Request failed.");
  return data;
}
export { API };
