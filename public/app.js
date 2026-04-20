const socket = io();

// UI Elements
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('excel-file');
const fileNameDisplay = document.getElementById('file-name-display');
const messageText = document.getElementById('message-text');
const previewBtn = document.getElementById('preview-btn');
const startBtn = document.getElementById('start-btn');

// Auth elements
const connectionStatus = document.getElementById('connection-status');
const qrContainer = document.getElementById('qr-container');
const qrLoader = document.getElementById('qr-loader');
const qrImage = document.getElementById('qr-image');
const qrInstruction = document.getElementById('qr-instruction');
const successContainer = document.getElementById('success-container');

// Stats elements
const statTotal = document.getElementById('stat-total');
const statSent = document.getElementById('stat-sent');
const statFailed = document.getElementById('stat-failed');

// Terminal
const terminalLog = document.getElementById('terminal-log');
const logoutBtn = document.getElementById('logout-btn');
const downloadFailedBtn = document.getElementById('download-failed-btn');

// State
let parsedData = null;
let isWhatsAppReady = false;
let sentCount = 0;
let failedCount = 0;
let failedContactsData = [];

// Helper: Log to terminal
function log(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `log-line ${type}`;
    const timestamp = new Date().toLocaleTimeString();
    el.textContent = `[${timestamp}] ${msg}`;
    terminalLog.appendChild(el);
    terminalLog.scrollTop = terminalLog.scrollHeight;
}

// File Drag & Drop
dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('dragover');
});

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files.length) {
        fileInput.files = e.dataTransfer.files;
        handleFileSelect();
    }
});

fileInput.addEventListener('change', handleFileSelect);

messageText.addEventListener('input', validateForm);

function handleFileSelect() {
    if (fileInput.files.length > 0) {
        const file = fileInput.files[0];
        fileNameDisplay.textContent = file.name;
        log(`File selected: ${file.name}`, 'info');
        validateForm();
    }
}

function validateForm() {
    if (fileInput.files.length > 0 && messageText.value.trim() !== '') {
        previewBtn.classList.remove('disabled');
    } else {
        previewBtn.classList.add('disabled');
    }
}

// Upload and Parse
previewBtn.addEventListener('click', async () => {
    if (previewBtn.classList.contains('disabled')) return;

    const formData = new FormData();
    formData.append('file', fileInput.files[0]);
    formData.append('message', messageText.value);

    log('Uploading and parsing data...', 'warn');
    previewBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Processing...';

    try {
        const res = await fetch('/api/upload', {
            method: 'POST',
            body: formData
        });
        const data = await res.json();

        if (data.success) {
            parsedData = data.contacts;
            log(`Found ${data.totalRows} rows. Valid contacts: ${data.validContacts}. Ignored: ${data.ignored}`, 'success');
            statTotal.textContent = data.validContacts;

            if (data.validContacts > 0 && isWhatsAppReady) {
                startBtn.classList.remove('disabled');
            }
        } else {
            log(data.error, 'error');
        }
    } catch (err) {
        log('Upload failed: ' + err.message, 'error');
    } finally {
        previewBtn.innerHTML = 'PREVIEW & LOAD DATA';
    }
});

// Socket.io Events
socket.on('qr_code', (qrDataUrl) => {
    log('New QR code generated. Please scan it.', 'info');
    qrLoader.style.display = 'none';
    qrImage.style.display = 'block';
    qrImage.src = qrDataUrl;
    qrInstruction.textContent = 'Scan QR code with WhatsApp';

    qrContainer.style.display = 'flex';
    successContainer.style.display = 'none';

    connectionStatus.textContent = 'Pending Scan...';
    connectionStatus.className = 'status-badge offline';
});

socket.on('whatsapp_authenticated', () => {
    log('WhatsApp authenticated successfully!', 'success');
});

socket.on('whatsapp_ready', () => {
    log('WhatsApp Client is Ready!', 'success');
    isWhatsAppReady = true;

    qrContainer.style.display = 'none';
    successContainer.style.display = 'flex';

    connectionStatus.textContent = 'Connected';
    connectionStatus.className = 'status-badge online';
    if (logoutBtn) logoutBtn.style.display = 'inline-block';

    if (parsedData && parsedData.length > 0) {
        startBtn.classList.remove('disabled');
    }
});

socket.on('whatsapp_disconnected', (reason) => {
    log(`WhatsApp disconnected: ${reason}`, 'error');
    isWhatsAppReady = false;
    startBtn.classList.add('disabled');

    successContainer.style.display = 'none';
    qrContainer.style.display = 'flex';
    qrImage.style.display = 'none';
    qrLoader.style.display = 'block';
    qrInstruction.textContent = 'Reconnecting...';

    connectionStatus.textContent = 'Disconnected';
    connectionStatus.className = 'status-badge offline';
    if (logoutBtn) logoutBtn.style.display = 'none';
});

socket.on('campaign_status', (data) => {
    if (data.status === 'sending') {
        log(`Sending -> ${data.contact.formattedPhone} (${data.contact.Name || 'Unknown'})`, 'info');
    } else if (data.status === 'success') {
        sentCount++;
        statSent.textContent = sentCount;
        log(`Success -> ${data.contact.formattedPhone}`, 'success');
    } else if (data.status === 'failed') {
        failedCount++;
        statFailed.textContent = failedCount;
        failedContactsData.push({ ...data.contact, ErrorReason: data.error });
        log(`Failed -> ${data.contact.formattedPhone}: ${data.error}`, 'error');
    }
});

socket.on('campaign_completed', (data) => {
    log(`Campaign complete! Total processed: ${data.total}`, 'success');
    startBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> START CAMPAIGN';
    startBtn.classList.remove('disabled');
    if (failedContactsData.length > 0 && downloadFailedBtn) {
        downloadFailedBtn.style.display = 'inline-block';
    }
});

// Start Campaign
startBtn.addEventListener('click', async () => {
    if (startBtn.classList.contains('disabled')) return;

    // Reset counters
    sentCount = 0;
    failedCount = 0;
    failedContactsData = [];
    statSent.textContent = '0';
    statFailed.textContent = '0';
    if (downloadFailedBtn) downloadFailedBtn.style.display = 'none';

    startBtn.classList.add('disabled');
    startBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> SENDING...';
    log('Starting campaign...', 'warn');

    try {
        const res = await fetch('/api/start-campaign', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                contacts: parsedData,
                message: messageText.value
            })
        });

        const data = await res.json();
        if (!data.success) {
            log('Error: ' + data.error, 'error');
            startBtn.classList.remove('disabled');
            startBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> START CAMPAIGN';
        }
    } catch (err) {
        log('Failed to start campaign: ' + err.message, 'error');
        startBtn.classList.remove('disabled');
        startBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> START CAMPAIGN';
    }
});

// Logout Handling
if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
        try {
            logoutBtn.disabled = true;
            logoutBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
            log('Logging out from WhatsApp...', 'warn');
            const res = await fetch('/api/logout', { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                log('Logout successful', 'success');
            } else {
                log('Logout failed: ' + data.error, 'error');
            }
        } catch (err) {
            log('Logout failed: ' + err.message, 'error');
        } finally {
            logoutBtn.disabled = false;
            logoutBtn.innerHTML = 'Logout';
        }
    });
}

// Download Failed Contacts
if (downloadFailedBtn) {
    downloadFailedBtn.addEventListener('click', async () => {
        try {
            log('Generating Excel file for failed contacts...', 'info');
            const res = await fetch('/api/export-failed', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ failedContacts: failedContactsData })
            });

            if (res.ok) {
                const blob = await res.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'failed_contacts.xlsx';
                document.body.appendChild(a);
                a.click();
                a.remove();
                window.URL.revokeObjectURL(url);
                log('Download started', 'success');
            } else {
                const data = await res.json();
                log('Export failed: ' + data.error, 'error');
            }
        } catch (err) {
            log('Failed to export: ' + err.message, 'error');
        }
    });
}
