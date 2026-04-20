const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');

let client;
let isReady = false;
let ioInstance;

function initializeWhatsApp(io) {
    ioInstance = io;

    client = new Client({
        authStrategy: new LocalAuth(),
        puppeteer: {
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
            headless: true
        }
    });

    client.on('qr', async (qr) => {
        console.log('QR RECEIVED');
        try {
            const qrDataUrl = await qrcode.toDataURL(qr);
            if (ioInstance) {
                ioInstance.emit('qr_code', qrDataUrl);
            }
        } catch (err) {
            console.error('Error generating QR code data URL', err);
        }
    });

    client.on('ready', () => {
        console.log('Client is ready!');
        isReady = true;
        if (ioInstance) {
            ioInstance.emit('whatsapp_ready');
        }
    });

    client.on('authenticated', () => {
        console.log('AUTHENTICATED');
        if (ioInstance) {
            ioInstance.emit('whatsapp_authenticated');
        }
    });

    client.on('auth_failure', msg => {
        console.error('AUTHENTICATION FAILURE', msg);
        if (ioInstance) {
            ioInstance.emit('whatsapp_auth_failure', msg);
        }
    });

    client.on('disconnected', (reason) => {
        console.log('Client was logged out', reason);
        isReady = false;
        if (ioInstance) {
            ioInstance.emit('whatsapp_disconnected', reason);
        }

        // Re-initialize the client so a new QR code can be generated
        setTimeout(() => {
            if (client) {
                client.destroy().catch(() => { });
            }
            initializeWhatsApp(ioInstance);
        }, 2000);
    });

    try {
        client.initialize();
    } catch (err) {
        console.error('Error initializing WhatsApp client:', err);
    }
}

async function startCampaign(contacts, messageTemplate, campaignId) {
    if (!isReady || !client) {
        throw new Error('WhatsApp is not ready. Please wait or scan the QR code.');
    }

    // Don't await the loop here, run async to free up the request
    (async () => {
        for (let i = 0; i < contacts.length; i++) {
            const contact = contacts[i];

            // Allow sending specialized message per row but if not then use general message
            // Wait, replace placeholders in messageTemplate if needed? 
            let finalMessage = messageTemplate;
            for (const key of Object.keys(contact)) {
                if (key !== 'originalPhone' && key !== 'formattedPhone') {
                    // Safe replace all without regex special chars breaking
                    finalMessage = finalMessage.split(`{{${key}}}`).join(contact[key] || '');
                }
            }

            try {
                if (ioInstance) {
                    ioInstance.emit(`campaign_status`, {
                        campaignId,
                        contact: contact,
                        status: 'sending'
                    });
                }

                await client.sendMessage(contact.formattedPhone, finalMessage);

                if (ioInstance) {
                    ioInstance.emit(`campaign_status`, {
                        campaignId,
                        contact: contact,
                        status: 'success'
                    });
                }

                // Add a delay between 2s and 5s to make it faster while still avoiding immediate spam bans
                const delay = Math.floor(Math.random() * 3000) + 2000;
                await new Promise(resolve => setTimeout(resolve, delay));

            } catch (err) {
                console.error(`Failed to send to ${contact.formattedPhone}`, err);
                if (ioInstance) {
                    ioInstance.emit(`campaign_status`, {
                        campaignId,
                        contact: contact,
                        status: 'failed',
                        error: err.toString()
                    });
                }
            }
        }

        if (ioInstance) {
            ioInstance.emit(`campaign_completed`, { campaignId, total: contacts.length });
        }
    })();
}

function getClientStatus() {
    return isReady;
}

async function logoutClient() {
    if (client) {
        try {
            await client.logout();
            return true;
        } catch (err) {
            console.error('Logout error:', err);
            try { await client.destroy(); } catch (e) { }
            isReady = false;

            // If it failed to logout cleanly, manually trigger the disconnect flow
            if (ioInstance) {
                ioInstance.emit('whatsapp_disconnected', 'Forced destruction on logout failure');
            }
            setTimeout(() => {
                initializeWhatsApp(ioInstance);
            }, 2000);

            return true;
        }
    }
    return false;
}

module.exports = {
    initializeWhatsApp,
    startCampaign,
    getClientStatus,
    logoutClient
};
