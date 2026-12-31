const GAME_ID = "ashen-veil";

export async function reportAshenProgress({ status, summary, payload }) {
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

export function snapshotFromState(state) {
  return {
    act: state.act,
    checkpointAct: state.checkpointAct,
    choices: state.choices,
    approval: state.approval,
    stats: state.stats,
    flags: state.flags,
  };
}
