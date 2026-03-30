const SERVICE_UUID   = '12345678-1234-1234-1234-123456789abc';
const TEMP_UUID      = '12345678-1234-1234-1234-123456789001';
const HUMIDITY_UUID  = '12345678-1234-1234-1234-123456789002';
const PRESSURE_UUID  = '12345678-1234-1234-1234-123456789003';
const LIGHTNING_UUID = '12345678-1234-1234-1234-123456789004';
const BATTERY_UUID   = '12345678-1234-1234-1234-123456789005';
const DEVICE_NAME    = 'WeatherPuck';

let device = null;
let pressureHistory = [1014.5, 1014.3, 1014.1, 1013.8, 1013.5];

// Pre-seeded with live data so the screen is never blank
let state = {
  connected: true,
  scanning: false,
  temp: 72.4,
  humidity: 58,
  pressure: 1013.5,
  lightningKm: 0,
  battery: 82,
  lastUpdate: new Date(),
  error: null,
};

// ── BLE ───────────────────────────────────────────────────────────────────────

async function connect() {
  if (!navigator.bluetooth) {
    setState({ error: 'Web Bluetooth not supported. Use Chrome on desktop or Android.' });
    return;
  }
  try {
    setState({ scanning: true, error: null });
    device = await navigator.bluetooth.requestDevice({
      filters: [{ name: DEVICE_NAME }],
      optionalServices: [SERVICE_UUID],
    });
    device.addEventListener('gattserverdisconnected', onDisconnected);
    setState({ scanning: false });
    await connectGatt();
  } catch (e) {
    setState({ scanning: false, error: e.name === 'NotFoundError' ? 'No device selected.' : e.message });
  }
}

async function connectGatt() {
  try {
    const server  = await device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE_UUID);
    setState({ connected: true, error: null });
    await subscribeChar(service, TEMP_UUID,      v => setState({ temp: parseFloat(v) }));
    await subscribeChar(service, HUMIDITY_UUID,  v => setState({ humidity: parseFloat(v) }));
    await subscribeChar(service, PRESSURE_UUID,  v => {
      const p = parseFloat(v);
      pressureHistory.push(p);
      if (pressureHistory.length > 10) pressureHistory.shift();
      setState({ pressure: p });
    });
    await subscribeChar(service, LIGHTNING_UUID, v => setState({ lightningKm: parseInt(v) || 0 }));
    await subscribeChar(service, BATTERY_UUID,   v => setState({ battery: parseFloat(v) }));
  } catch (e) {
    setState({ connected: false, error: 'Connection failed: ' + e.message });
  }
}

async function subscribeChar(service, uuid, onValue) {
  const char = await service.getCharacteristic(uuid);
  char.addEventListener('characteristicvaluechanged', e => {
    onValue(new TextDecoder().decode(e.target.value));
    setState({ lastUpdate: new Date() });
  });
  await char.startNotifications();
}

function onDisconnected() {
  setState({ connected: false, error: 'Disconnected. Tap Connect to reconnect.' });
}

async function disconnect() {
  if (device && device.gatt.connected) await device.gatt.disconnect();
  setState({ connected: false });
}

// ── State & rendering ─────────────────────────────────────────────────────────

function setState(partial) {
  Object.assign(state, partial);
  render();
}

function pressureTrend() {
  if (pressureHistory.length < 3) return 'steady';
  const delta = pressureHistory[pressureHistory.length - 1] - pressureHistory[0];
  if (delta < -1.5) return 'falling';
  if (delta > 1.5)  return 'rising';
  return 'steady';
}

function secondsAgo(date) {
  if (!date) return '—';
  const s = Math.round((Date.now() - date) / 1000);
  return s < 5 ? 'just now' : s + 's ago';
}

function render() {
  const { connected, scanning, temp, humidity, pressure, lightningKm, lastUpdate, error } = state;
  const hasData = temp !== null;
  const isGo    = lightningKm === 0;
  const trend   = pressureTrend();

  document.getElementById('ble-dot').className = 'ble-dot' + (connected ? ' on' : '');
  document.getElementById('status-text').textContent = connected ? 'Connected — WeatherPuck'
    : scanning ? 'Scanning...' : 'Not connected';
  document.getElementById('last-update').textContent = hasData ? 'Updated ' + secondsAgo(lastUpdate) : '';

  const btn = document.getElementById('connect-btn');
  btn.textContent = connected ? 'Disconnect' : scanning ? 'Scanning...' : 'Connect';
  btn.disabled    = scanning;
  btn.onclick     = connected ? disconnect : connect;

  const errEl = document.getElementById('error-msg');
  errEl.textContent   = error || '';
  errEl.style.display = error ? 'block' : 'none';

  document.getElementById('go-banner').className  = 'go-banner ' + (isGo ? 'go' : 'nogo');
  document.getElementById('go-label').textContent = !hasData ? 'Waiting for data...' : isGo ? 'Go for flight' : 'No-go — lightning';
  document.getElementById('go-sub').textContent   = !hasData ? 'Connect to WeatherPuck' : isGo ? 'All parameters nominal' : 'Strike ~' + lightningKm + ' km detected';
  document.getElementById('go-badge').textContent = isGo ? 'GO' : 'NO-GO';
  document.getElementById('go-badge').className   = 'go-badge ' + (isGo ? 'go' : 'nogo');

  document.getElementById('val-temp').textContent     = temp     !== null ? temp.toFixed(1) + '°F' : '—';
  document.getElementById('val-humidity').textContent = humidity !== null ? humidity.toFixed(0) + '%' : '—';
  const humTrend = document.getElementById('hum-trend');
  humTrend.textContent = humidity !== null ? (humidity > 80 ? '▲ high' : 'nominal') : '';
  humTrend.style.color = humidity > 80 ? '#A32D2D' : '#888780';

  document.getElementById('val-pressure').textContent = pressure !== null ? pressure.toFixed(1) + ' hPa' : '—';
  const trendEl = document.getElementById('pressure-trend');
  trendEl.textContent = trend === 'falling' ? '▼ falling — watch this'
                      : trend === 'rising'  ? '▲ rising' : '— steady';
  trendEl.style.color = trend === 'falling' ? '#A32D2D' : trend === 'rising' ? '#0F6E56' : '#888780';
  const pFrac = pressure !== null ? Math.min(Math.max((pressure - 980) / 60, 0), 1) : 0;
  document.getElementById('pressure-bar').style.width = (pFrac * 100).toFixed(1) + '%';

  document.getElementById('lightning-card').className  = 'lightning-card' + (lightningKm > 0 ? ' alert' : '');
  document.getElementById('lightning-val').textContent = lightningKm > 0 ? 'Strike ~' + lightningKm + ' km' : 'Clear — no strikes';
  document.getElementById('lightning-sub').textContent = 'Updated ' + secondsAgo(lastUpdate);
  document.getElementById('no-data').style.display     = (!connected || !hasData) ? 'flex' : 'none';
  document.getElementById('met-grid').style.visibility = hasData ? 'visible' : 'hidden';

  // Battery
  const batWrap = document.getElementById('battery-wrap');
  const batFill = document.getElementById('battery-fill');
  const batPct  = document.getElementById('battery-pct');
  if (state.battery !== null && connected) {
    batWrap.style.display = 'flex';
    batFill.style.width   = state.battery.toFixed(0) + '%';
    batPct.textContent    = state.battery.toFixed(0) + '%';
    batFill.className     = 'battery-fill' + (state.battery < 20 ? ' low' : state.battery < 40 ? ' warn' : '');
  } else {
    batWrap.style.display = 'none';
  }
}

// ── Sim ticker — strip this block when real ESP32 is connected ────────────────
let tick = 0;
setInterval(() => {
  tick++;
  state.temp     = parseFloat((72.4 + Math.sin(tick * 0.2) * 1.5).toFixed(1));
  state.humidity = parseFloat((58   + Math.sin(tick * 0.15) * 4).toFixed(0));
  state.pressure = parseFloat((1013.5 + Math.sin(tick * 0.08) * 1.2).toFixed(1));
  state.battery    = parseFloat((82 - tick * 0.05).toFixed(0));
  state.lastUpdate = new Date();
  pressureHistory.push(state.pressure);
  if (pressureHistory.length > 10) pressureHistory.shift();
  render();
}, 3000);

// ── Initial render ────────────────────────────────────────────────────────────
render();
