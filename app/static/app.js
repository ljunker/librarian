const statusEl = document.getElementById("status");
const shelfInput = document.getElementById("shelfQr");
const isbnInput = document.getElementById("isbn");
const scanShelfBtn = document.getElementById("scanShelf");
const scanIsbnBtn = document.getElementById("scanIsbn");
const saveBtn = document.getElementById("save");
const refreshBtn = document.getElementById("refresh");
const listEl = document.getElementById("list");
const video = document.getElementById("video");
const stopBtn = document.getElementById("stop");

let activeStream = null;
let detector = null;
let scanning = false;
let scanMode = null; // 'shelf' or 'isbn'
let zxReader = null;

function setStatus(message) {
  statusEl.textContent = message;
}

function supportsBarcodeDetector() {
  return "BarcodeDetector" in window;
}

function supportsZXing() {
  return typeof ZXing !== "undefined" && ZXing.BrowserMultiFormatReader;
}

async function initDetector() {
  if (!supportsBarcodeDetector()) {
    return null;
  }
  const formats = [
    "qr_code",
    "ean_13",
    "ean_8",
    "upc_a",
    "upc_e",
    "code_128",
  ];
  return new BarcodeDetector({ formats });
}

async function startCamera() {
  if (activeStream) return;
  try {
    activeStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    video.srcObject = activeStream;
    await video.play();
    setStatus("Camera ready");
  } catch (err) {
    console.error(err);
    setStatus("Camera error. Check permissions.");
  }
}

function stopCamera() {
  if (zxReader) {
    zxReader.reset();
  }
  if (activeStream) {
    activeStream.getTracks().forEach((track) => track.stop());
  }
  activeStream = null;
  video.srcObject = null;
  scanning = false;
  scanMode = null;
  setStatus("Camera stopped");
}

async function scanLoop() {
  if (!detector || !activeStream || !scanning) return;
  try {
    const barcodes = await detector.detect(video);
    if (barcodes.length > 0) {
      const code = barcodes[0].rawValue;
      if (scanMode === "shelf") {
        shelfInput.value = code;
      } else if (scanMode === "isbn") {
        isbnInput.value = code;
      }
      setStatus(`Scanned ${scanMode}: ${code}`);
      scanning = false;
      return;
    }
  } catch (err) {
    console.error(err);
  }
  requestAnimationFrame(scanLoop);
}

async function beginScan(mode) {
  scanMode = mode;
  detector = detector || (await initDetector());
  if (detector) {
    await startCamera();
    scanning = true;
    setStatus(`Scanning ${mode}...`);
    scanLoop();
    return;
  }

  if (!supportsZXing()) {
    setStatus("Barcode scanning not supported; use manual input.");
    return;
  }

  zxReader = zxReader || new ZXing.BrowserMultiFormatReader();
  scanning = true;
  setStatus(`Scanning ${mode}...`);
  zxReader.decodeFromVideoDevice(null, video, (result, err) => {
    if (result) {
      const code = result.getText();
      if (scanMode === "shelf") {
        shelfInput.value = code;
      } else if (scanMode === "isbn") {
        isbnInput.value = code;
      }
      setStatus(`Scanned ${scanMode}: ${code}`);
      scanning = false;
      zxReader.reset();
    }
    if (err && !scanning) {
      console.error(err);
    }
  });
}

async function saveMapping() {
  const shelf = shelfInput.value.trim();
  const isbn = isbnInput.value.trim();
  if (!shelf || !isbn) {
    setStatus("Need shelf QR and ISBN.");
    return;
  }
  try {
    const res = await fetch("/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shelf_qr: shelf, isbn }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || "Failed to save");
    }
    setStatus("Saved");
    isbnInput.value = "";
    await loadMappings();
  } catch (err) {
    console.error(err);
    setStatus("Save failed");
  }
}

function renderMappings(items) {
  listEl.innerHTML = "";
  if (!items.length) {
    listEl.innerHTML = "<div class=\"list-item\">No mappings yet.</div>";
    return;
  }
  for (const item of items) {
    const div = document.createElement("div");
    div.className = "list-item";
    div.innerHTML = `
      <strong>Shelf:</strong> ${item.shelf_qr}<br />
      <strong>ISBN:</strong> ${item.isbn}<br />
      <span>${new Date(item.created_at).toLocaleString()}</span>
    `;
    listEl.appendChild(div);
  }
}

async function loadMappings() {
  try {
    const res = await fetch("/api/mappings");
    const data = await res.json();
    renderMappings(data);
  } catch (err) {
    console.error(err);
  }
}

scanShelfBtn.addEventListener("click", () => beginScan("shelf"));
scanIsbnBtn.addEventListener("click", () => beginScan("isbn"));
saveBtn.addEventListener("click", saveMapping);
refreshBtn.addEventListener("click", loadMappings);
stopBtn.addEventListener("click", stopCamera);

window.addEventListener("load", loadMappings);

if (
  location.protocol !== "https:" &&
  location.hostname !== "localhost" &&
  location.hostname !== "127.0.0.1"
) {
  setStatus("Camera may require HTTPS on mobile browsers.");
}
