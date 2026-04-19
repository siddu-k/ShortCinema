const monitorCardsElement = document.getElementById("monitor-cards");
const monitorStatusElement = document.getElementById("monitor-status");
const activeServerElement = document.getElementById("active-server");

const nodeEndpoints = [
  { name: "app1", url: "/_node/app1/metrics/system" },
  { name: "app2", url: "/_node/app2/metrics/system" },
  { name: "app3", url: "/_node/app3/metrics/system" },
];

function setStatus(message, isError = false) {
  monitorStatusElement.textContent = message;
  monitorStatusElement.className = isError ? "status error" : "status success";
}

function formatUptime(seconds) {
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}h ${m}m ${s}s`;
}

function healthFrom(cpu, memory) {
  const score = 100 - (cpu * 0.5 + memory * 0.5);
  if (score >= 70) {
    return "Strong";
  }
  if (score >= 40) {
    return "Moderate";
  }
  return "Weak";
}

function renderCards(results) {
  monitorCardsElement.innerHTML = "";

  results.forEach((result) => {
    const card = document.createElement("article");
    card.className = `monitor-card ${result.ok ? "ok" : "down"}`;

    if (!result.ok) {
      card.innerHTML = `
        <h3>${result.name}</h3>
        <p class="meta">Status: DOWN</p>
        <p>${result.error}</p>
      `;
      monitorCardsElement.appendChild(card);
      return;
    }

    const m = result.data;
    card.innerHTML = `
      <h3>${result.name}</h3>
      <p class="meta">Container: ${m.instance}</p>
      <p>CPU: <strong>${m.cpu_percent}%</strong></p>
      <p>Memory: <strong>${m.memory_percent}%</strong></p>
      <p>Uptime: <strong>${formatUptime(m.uptime_seconds)}</strong></p>
      <p>Strength: <strong>${healthFrom(m.cpu_percent, m.memory_percent)}</strong></p>
    `;
    monitorCardsElement.appendChild(card);
  });
}

function updateSummary(results) {
  const healthy = results.filter((r) => r.ok);
  const avgCpu = healthy.length
    ? healthy.reduce((sum, r) => sum + r.data.cpu_percent, 0) / healthy.length
    : 0;
  const avgMemory = healthy.length
    ? healthy.reduce((sum, r) => sum + r.data.memory_percent, 0) / healthy.length
    : 0;

  document.getElementById("healthy-instances").textContent = String(healthy.length);
  document.getElementById("avg-cpu").textContent = `${avgCpu.toFixed(2)}%`;
  document.getElementById("avg-memory").textContent = `${avgMemory.toFixed(2)}%`;
}

async function fetchActiveRoute() {
  try {
    const response = await fetch("/health");
    const data = await response.json();
    activeServerElement.textContent = data.instance;
  } catch (error) {
    activeServerElement.textContent = "unavailable";
  }
}

async function fetchNodeMetrics(node) {
  try {
    const response = await fetch(node.url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return {
      name: node.name,
      ok: true,
      data: await response.json(),
    };
  } catch (error) {
    return {
      name: node.name,
      ok: false,
      error: error.message,
    };
  }
}

async function refreshMonitoring() {
  const results = await Promise.all(nodeEndpoints.map(fetchNodeMetrics));
  renderCards(results);
  updateSummary(results);

  const healthyCount = results.filter((r) => r.ok).length;
  if (healthyCount === nodeEndpoints.length) {
    setStatus("All instances healthy");
  } else {
    setStatus(`${healthyCount}/${nodeEndpoints.length} instances healthy`, true);
  }

  await fetchActiveRoute();
}

document.getElementById("refresh-btn").addEventListener("click", refreshMonitoring);

refreshMonitoring();
setInterval(refreshMonitoring, 5000);
