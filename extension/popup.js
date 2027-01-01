const SECRET_KEYS = /password|passwd|token|secret|api_?key|cookie|authorization/i;
function stripSecrets(value) {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (!SECRET_KEYS.test(key)) out[key] = stripSecrets(item);
    }
    return out;
  }
  return value;
}
async function activeTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0];
}
document.getElementById('save').addEventListener('click', async () => {
  const status = document.getElementById('status');
  try {
    const packet = stripSecrets(JSON.parse(document.getElementById('packet').value));
    await chrome.storage.local.set({ flipscoutPacket: packet });
    status.textContent = 'Packet saved locally with secrets stripped. Stop before publish.';
  } catch (error) {
    status.textContent = 'Packet JSON could not be read.';
  }
});
document.getElementById('fill').addEventListener('click', async () => {
  const tab = await activeTab();
  const { flipscoutPacket } = await chrome.storage.local.get('flipscoutPacket');
  if (!tab || !flipscoutPacket) return;
  await chrome.tabs.sendMessage(tab.id, { type: 'flipscout-fill-draft', packet: flipscoutPacket });
  document.getElementById('status').textContent = 'Fill requested. Review the draft and stop before publish.';
});
