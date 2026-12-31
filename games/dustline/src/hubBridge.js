const GAME_ID = "dustline";

export async function reportDustlineProgress({ status, summary, payload }) {
  try {
    const me = await fetch("/api/auth/me", { credentials: "include" }).then((r) => r.json());
    if (!me.user) return false;
    const response = await fetch(`/api/progress/${GAME_ID}`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, summary, payload }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
